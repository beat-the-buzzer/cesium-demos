## orbital-elements.vue —— 开普勒六根数交互式演示

### 功能概览

- 在 Cesium 中绘制一个由用户可编辑的开普勒六根数定义的闭合椭圆轨道。
- 支持 6 种概念标注（半长轴 $a$、偏心率 $e$、春分点 $\gamma$ / 升交点赤经 $\Omega$、近地点幅角 $\omega$、轨道面、黄道面），帮助理解轨道几何。
- 可选的赤道面开关、地球透明开关。
- 自动计算近地点/远地点高度、轨道周期，并在近地点低于地表时告警。

---

### 一、开普勒六根数的物理意义

| 符号 | 名称 | 单位 | 取值范围 | 控制什么 |
| --- | --- | --- | --- | --- |
| $a$ | 半长轴 (semi-major axis) | km | [6600, 60000] | 轨道椭圆的大小，决定轨道周期 |
| $e$ | 偏心率 (eccentricity) | 无量纲 | [0, 0.9] | 椭圆的形状；$e = 0$ 为正圆，$e$ 越接近 1 越扁 |
| $i$ | 轨道倾角 (inclination) | ° | [0, 180] | 轨道面与赤道面的夹角 |
| $\Omega$ | 升交点赤经 (RAAN) | ° | [0, 360] | 升交点（轨道自南向北穿越赤道的点）在惯性系 X/Y 平面上的经度 |
| $\omega$ | 近地点幅角 (argument of perigee) | ° | [0, 360] | 近地点在轨道面内相对于升交点的角度 |
| $\nu$ | 真近点角 (true anomaly) | ° | [0, 360] | 卫星在轨道上当前位置相对于近地点的角度 |

六根数中，$a$、$e$ 决定轨道的"大小与形状"，$i$、$\Omega$、$\omega$ 决定轨道面在惯性系中的"朝向"，$\nu$ 决定卫星"此刻在轨道上的位置"。

---

### 二、派生参数计算

以下三个量是六根数的直接推论，用于左侧信息面板展示：

#### 轨道周期（开普勒第三定律）

$$
T = 2\pi \sqrt{\frac{a^3}{\mu}}
$$

其中 $\mu = 398600.4418\ \mathrm{km^3/s^2}$ 为地球引力常数（代码中 `MU` 常量）。实现：

```ts
periodMin = (2 * Math.PI * Math.sqrt((a * a * a) / MU)) / 60;
```

#### 近地点 / 远地点高度

椭圆近点距离地心 $r_p = a(1 - e)$，远点 $r_a = a(1 + e)$。减去地球半径 $R_\oplus = 6371\ \mathrm{km}$ 得到地面以上的高度：

$$
h_p = a(1 - e) - R_\oplus, \qquad h_a = a(1 + e) - R_\oplus
$$

代码实现（`derived.perigeeAlt / apogeeAlt`）：

```ts
perigeeAlt = a * (1 - e) - EARTH_RADIUS_KM;
apogeeAlt = a * (1 + e) - EARTH_RADIUS_KM;
```

当 `perigeeAlt < 0` 时，UI 显示黄色告警，提示当前根数不构成可行轨道。

---

### 三、核心几何：近焦点坐标系 → 惯性系

#### 3.0 一句话总结

- `rotationBasis()` 算出**近焦点坐标系的两个坐标轴在惯性系中的方向**（两个单位向量 $\mathbf{P}$、$\mathbf{Q}$）。
- `perifocalToFixed(x, y, P, Q)` 用这两个基向量做**线性组合** $\mathbf{p} = x\mathbf{P} + y\mathbf{Q}$，把"近焦点系里的坐标 $(x,y)$"翻译成"惯性系里的位置"。

只要基向量算对了，坐标变换就是一次乘法加一次加法。

#### 3.1 两个坐标系分别是什么

**近焦点坐标系（Perifocal Frame）**

| 元素 | 定义 |
| --- | --- |
| 原点 | 地心（= 椭圆的一个焦点 $F_1$） |
| $\hat{x}_p$ | 指向**近地点** |
| $\hat{y}_p$ | 在轨道面内，从 $\hat{x}_p$ 沿卫星运动方向转 $90^\circ$ |
| $\hat{z}_p$ | $\hat{x}_p \times \hat{y}_p$，即轨道面法向（角动量方向） |

在这个坐标系里，轨道方程最简单（第三个分量恒为 0，因为整条轨道都在 $x_p y_p$ 平面内）：

$$
\vec{r}_p = \bigl(r\cos\nu,\ r\sin\nu,\ 0\bigr), \qquad
r = \frac{a(1-e^2)}{1+e\cos\nu}
$$

**惯性系（ECI，Cesium 的 `Cartesian3` 就在这个系下）**

| 元素 | 定义 |
| --- | --- |
| 原点 | 地心 |
| $\hat{X}$ | 指向**春分点** |
| $\hat{Y}$ | 赤道面内，从 $\hat{X}$ 沿自转方向转 $90^\circ$ |
| $\hat{Z}$ | 指向北极 |

即：**近焦点系是"轨道自己的语言"，惯性系是"Cesium 听得懂的语言"**，两者之间必须做一次翻译。（Cesium 内部实际是 ECEF，本页面因无时间演化，ECI 与 ECEF 无差异，详见第九节。）

#### 3.2 为什么需要三次旋转

把"近焦点系"摆回"惯性系"中的正确朝向，需要 3 个独立角度，每个角度对应一次绕主轴的旋转：

$$
\underbrace{\begin{pmatrix} X \\ Y \\ Z \end{pmatrix}}_{\text{惯性系}}
= \underbrace{R_z(\Omega)\,R_x(i)\,R_z(\omega)}_{\text{旋转矩阵 } R}
\underbrace{\begin{pmatrix} x_p \\ y_p \\ 0 \end{pmatrix}}_{\text{近焦点系}}
$$

注意矩阵乘法的**作用顺序是从右往左**，但按几何构造（人脑更容易理解的顺序）来读是这样的：

| 步骤 | 旋转 | 几何含义 |
| --- | --- | --- |
| ① | $R_z(\omega)$ | 在近焦点系里先把 $\hat{x}_p$ 轴旋到"升交点方向"；旋转后原 $\hat{x}_p$（指向近地点）与新 $\hat{x}$ 轴（升交点）夹角为 $\omega$ |
| ② | $R_x(i)$ | 绕"升交点方向"旋转 $i$，把轨道面从贴在赤道面上倾斜到目标倾角；旋转后 $\hat{z}$ 轴变成轨道面法向 |
| ③ | $R_z(\Omega)$ | 绕惯性系 $\hat{Z}$ 轴（北极）旋转 $\Omega$，把升交点从"春分点方向"旋到目标赤经 |

经过这三次旋转，近焦点系的三个轴就获得了在惯性系中的正确朝向。

#### 3.3 旋转基向量 $\mathbf{P}$ 和 $\mathbf{Q}$（`rotationBasis` 函数）

三个具体的旋转矩阵（分别代入 $\omega$、$i$、$\Omega$）：

$$
R_z(\omega) = \begin{pmatrix} \cos\omega & -\sin\omega & 0 \\ \sin\omega & \cos\omega & 0 \\ 0 & 0 & 1 \end{pmatrix}
$$

$$
R_x(i) = \begin{pmatrix} 1 & 0 & 0 \\ 0 & \cos i & -\sin i \\ 0 & \sin i & \cos i \end{pmatrix}
$$

$$
R_z(\Omega) = \begin{pmatrix} \cos\Omega & -\sin\Omega & 0 \\ \sin\Omega & \cos\Omega & 0 \\ 0 & 0 & 1 \end{pmatrix}
$$

按 $R = R_z(\Omega)\,R_x(i)\,R_z(\omega)$ 依次相乘（矩阵作用顺序从右往左），得到完整的旋转矩阵：

$$
\begin{aligned}
R &= R_z(\Omega)\,R_x(i)\,R_z(\omega) \\
&= \begin{pmatrix}
\cos\Omega\cos\omega - \sin\Omega\sin\omega\cos i &
-\cos\Omega\sin\omega - \sin\Omega\cos\omega\cos i &
\sin\Omega\sin i \\
\sin\Omega\cos\omega + \cos\Omega\sin\omega\cos i &
-\sin\Omega\sin\omega + \cos\Omega\cos\omega\cos i &
-\cos\Omega\sin i \\
\sin\omega\sin i &
\cos\omega\sin i &
\cos i
\end{pmatrix}
\end{aligned}
$$

$R$ 的三列就是近焦点系三个轴在惯性系中的方向向量：

| 列 | 含义 | 符号 |
| --- | --- | --- |
| 第 1 列 | 近焦点 $x_p$ 轴（指向近地点） | $\mathbf{P}$ |
| 第 2 列 | 近焦点 $y_p$ 轴（轨道面内垂直于 $\mathbf{P}$） | $\mathbf{Q}$ |
| 第 3 列 | 轨道面法向（角动量方向） | $\mathbf{W}$ |

第三列 $\mathbf{W} = (\sin\Omega\sin i,\ -\cos\Omega\sin i,\ \cos i)^T$ 代码未使用，但若要画轨道面法向或算角动量，可直接取用。

**关键观察：只需要 $R$ 的前两列。** 因为近焦点坐标的第三个分量恒为 0：

$$
\begin{pmatrix} X \\ Y \\ Z \end{pmatrix}
= R \begin{pmatrix} x_p \\ y_p \\ 0 \end{pmatrix}
= x_p \underbrace{\begin{pmatrix} R_{11} \\ R_{21} \\ R_{31} \end{pmatrix}}_{\mathbf{P}}
+ y_p \underbrace{\begin{pmatrix} R_{12} \\ R_{22} \\ R_{32} \end{pmatrix}}_{\mathbf{Q}}
$$

也就是说：**只要算出 $R$ 的第一列 $\mathbf{P}$ 和第二列 $\mathbf{Q}$，第三列根本用不到**。这就是 `rotationBasis()` 只返回两个向量、而不保存完整 $3\times3$ 矩阵的原因。

**$\mathbf{P}$ 的逐步验证**：$\mathbf{P}$ 即 $\hat{x}$ 经三次旋转后的像，$\mathbf{P} = R_z(\Omega)R_x(i)R_z(\omega)\,\hat{x}$，其中 $\hat{x} = (1,0,0)^T$。

1. $R_z(\omega)\hat{x} = (\cos\omega,\ \sin\omega,\ 0)^T$
2. $R_x(i)$ 作用后：$(\cos\omega,\ \sin\omega\cos i,\ \sin\omega\sin i)^T$
3. $R_z(\Omega)$ 作用后：

$$
\mathbf{P} = \begin{pmatrix}
\cos\Omega\cos\omega - \sin\Omega\sin\omega\cos i \\
\sin\Omega\cos\omega + \cos\Omega\sin\omega\cos i \\
\sin\omega\sin i
\end{pmatrix}
$$

**$\mathbf{Q}$ 的逐步验证**：$\mathbf{Q} = R_z(\Omega)R_x(i)R_z(\omega)\,\hat{y}$，其中 $\hat{y} = (0,1,0)^T$。

1. $R_z(\omega)\hat{y} = (-\sin\omega,\ \cos\omega,\ 0)^T$
2. $R_x(i)$ 作用后：$(-\sin\omega,\ \cos\omega\cos i,\ \cos\omega\sin i)^T$
3. $R_z(\Omega)$ 作用后：

$$
\mathbf{Q} = \begin{pmatrix}
-\cos\Omega\sin\omega - \sin\Omega\cos\omega\cos i \\
-\sin\Omega\sin\omega + \cos\Omega\cos\omega\cos i \\
\cos\omega\sin i
\end{pmatrix}
$$

合并写成分量形式：

$$
\begin{aligned}
P_x &= \cos\Omega\cos\omega - \sin\Omega\sin\omega\cos i \\
P_y &= \sin\Omega\cos\omega + \cos\Omega\sin\omega\cos i \\
P_z &= \sin\omega\sin i \\
Q_x &= -\cos\Omega\sin\omega - \sin\Omega\cos\omega\cos i \\
Q_y &= -\sin\Omega\sin\omega + \cos\Omega\cos\omega\cos i \\
Q_z &= \cos\omega\sin i
\end{aligned}
$$

代码实现（`rotationBasis()`，变量命名一一对应：`cO = cos Ω`、`sO = sin Ω`、`cI = cos i`、`sI = sin i`、`cw = cos ω`、`sw = sin ω`）：

```ts
function rotationBasis() {
  const O = Cesium.Math.toRadians(elements.raan);  // Ω
  const I = Cesium.Math.toRadians(elements.i);     // i
  const w = Cesium.Math.toRadians(elements.argp);  // ω
  const cO = Math.cos(O), sO = Math.sin(O);        // cos Ω, sin Ω
  const cI = Math.cos(I), sI = Math.sin(I);        // cos i, sin i
  const cw = Math.cos(w), sw = Math.sin(w);        // cos ω, sin ω

  const P = new Cesium.Cartesian3(
    cO * cw - sO * sw * cI,   // cos Ω·cos ω − sin Ω·sin ω·cos i
    sO * cw + cO * sw * cI,   // sin Ω·cos ω + cos Ω·sin ω·cos i
    sw * sI,                  // sin ω·sin i
  );
  const Q = new Cesium.Cartesian3(
    -cO * sw - sO * cw * cI,  // −cos Ω·sin ω − sin Ω·cos ω·cos i
    -sO * sw + cO * cw * cI,  // −sin Ω·sin ω + cos Ω·cos ω·cos i
    cw * sI,                  // cos ω·sin i
  );
  return { P, Q };
}
```

#### 3.4 坐标变换（`perifocalToFixed` 函数）

近焦点系中的一点 $(x, y)$，本质是向量 $\vec{r} = x\hat{x}_p + y\hat{y}_p$。同一个物理点在惯性系下的表达，需要把基向量换成它们在惯性系下的表达，也就是 $\mathbf{P}$ 和 $\mathbf{Q}$：

$$
\mathbf{p} = x\,\mathbf{P} + y\,\mathbf{Q}
$$

写成矩阵形式就是 $\mathbf{p} = \begin{pmatrix} | & | \\ \mathbf{P} & \mathbf{Q} \\ | & | \end{pmatrix}\begin{pmatrix} x \\ y \end{pmatrix}$，与 $R(x, y, 0)^T$ 完全等价。考虑 km → m 的单位换算：

$$
\mathbf{p} = \bigl(x\,\mathbf{P} + y\,\mathbf{Q}\bigr) \times 1000 \quad (\mathrm{km \to m})
$$

实现：

```ts
function perifocalToFixed(x, y, P, Q) {
  return Cesium.Cartesian3.fromElements(
    (P.x * x + Q.x * y) * 1000,   // X = P_x·x + Q_x·y  (km → m)
    (P.y * x + Q.y * y) * 1000,   // Y = P_y·x + Q_y·y
    (P.z * x + Q.z * y) * 1000,   // Z = P_z·x + Q_z·y
    new Cesium.Cartesian3(),
  );
}
```

其中 `P.x * x + Q.x * y` 即 $X$ 分量；乘 $1000$ 是因为轨道力学用 km 计算，而 Cesium 内部用 m。

#### 3.5 数值验证（默认根数）

默认 $\Omega = 30^\circ,\ i = 45^\circ,\ \omega = 60^\circ$：

| 三角函数 | 值 |
| --- | --- |
| $\cos 30^\circ$ | $0.8660$ |
| $\sin 30^\circ$ | $0.5000$ |
| $\cos 45^\circ = \sin 45^\circ$ | $0.7071$ |
| $\cos 60^\circ$ | $0.5000$ |
| $\sin 60^\circ$ | $0.8660$ |

$$
\begin{aligned}
P_x &= 0.8660 \times 0.5 - 0.5 \times 0.8660 \times 0.7071 \approx 0.1268 \\
P_y &= 0.5 \times 0.5 + 0.8660 \times 0.8660 \times 0.7071 \approx 0.7803 \\
P_z &= 0.8660 \times 0.7071 \approx 0.6124
\end{aligned}
$$

模长验证（应为 1）：

$$
|\mathbf{P}| = \sqrt{0.1268^2 + 0.7803^2 + 0.6124^2} = \sqrt{1.0000} = 1 \;\checkmark
$$

近地点验证（默认 $a = 12000,\ e = 0.35$）：近焦点坐标 $(a(1-e),\ 0) = (7800,\ 0)$ km，惯性系位置 $7800\mathbf{P} \approx (989,\ 6086,\ 4777)$ km，其模长 $\sqrt{989^2 + 6086^2 + 4777^2} \approx 7800$ km，与旋转保距一致。

#### 3.6 几个值得注意的设计细节

**为什么不用 `Cesium.Matrix3` / `Cesium.Transforms`？** Cesium 确有 `Matrix3.fromRotationZ` 等 API，但此处只需要矩阵的前两列，构造完整 $3\times3$ 矩阵再做向量-矩阵乘法会多一次无用运算；直接展开成分量形式，JIT 更易优化，代码也与教科书公式一一对应。

**为什么 $\mathbf{P}$、$\mathbf{Q}$ 一定是单位向量且互相垂直？** 因为 $R$ 是正交矩阵（三次旋转矩阵的乘积仍正交），满足 $R^T R = I$，其列向量必然单位且两两正交，即 $|\mathbf{P}| = |\mathbf{Q}| = 1$、$\mathbf{P}\cdot\mathbf{Q} = 0$。实用副产品：$|\mathbf{p}| = \sqrt{x^2 + y^2}$ 恒成立——旋转不改变距离，这也是 3.5 节能通过验证的原因。

**$\mathbf{P} \times \mathbf{Q}$ 是什么？** 就是 $R$ 的第三列 $\mathbf{W}$，即轨道面的单位法向量（角动量方向）。代码里未用到，但若要画轨道面法向或计算轨道角动量，直接 `Cesium.Cartesian3.cross(P, Q, new Cartesian3())` 即可。

**这套方法论的通用性。** `rotationBasis` + `perifocalToFixed` 是航天动力学的标准做法，NASA、ESA、AGI STK 内部都用这套；任何二体轨道问题（行星、彗星、双星）都能套用。它与 `tle.vue` 中的 SGP4 模型是互补关系：开普勒六根数是**理想二体解析解**，SGP4 是**考虑摄动的数值传播模型**。

---

### 四、轨道点采样（`computeOrbitPoints`）

要在 Cesium 里画满 360° 椭圆轨道，需要把椭圆上的 361 个离散点传给 `polyline.positions`。关键选择是用什么参数来采样：

#### 为什么用**偏近点角 $E$**，而不是真近点角 $\nu$？

- 真近点角 $\nu$（`真近点角`滑块所控制的那个角）沿轨道运动不是匀速的，卫星在近地点附近快、远地点附近慢。若按 $\nu$ 均匀采样，近地点附近会挤成一团，远地点则稀疏。
- **偏近点角 $E$** 是一个几何辅助角，在近焦点坐标中椭圆方程可以用它写成简洁的参数形式，且对椭圆的覆盖是均匀的（相对于椭圆自身的弧长分布更均匀）。

#### 采样公式

椭圆半短轴 $b = a\sqrt{1 - e^2}$。对 $k = 0, 1, \ldots, 360$：

$$
\begin{aligned}
E_k &= \frac{k}{360} \cdot 2\pi \\
x_k &= a(\cos E_k - e) \\
y_k &= b\sin E_k
\end{aligned}
$$

最后通过 `perifocalToFixed(x_k, y_k, P, Q)` 转到惯性系。注意 $k = 0$ 和 $k = 360$ 会得到同一个点（起点和终点重合），保证 polyline 闭合。

#### 卫星当前位置（`computeSatellitePosition`）

卫星位置由当前真近点角 $\nu$ 决定，极坐标下地心距：

$$
r = \frac{a(1 - e^2)}{1 + e\cos\nu}
$$

然后在近焦点坐标中分解为 $(r\cos\nu,\ r\sin\nu)$，再通过 `perifocalToFixed` 旋转到惯性系。

---

### 五、概念标注的几何构造

所有标注函数都接收 `Cesium.Viewer` 引用，向 `viewer.entities` 中追加临时实体，并把实体存入 `annotationEntities` 数组，以便在切换标注或修改六根数时批量清除重建。

#### 公共辅助

- `addAnnoLine(v, from, to, dashed?, width?)`：画虚线或实线 polyline。
- `addAnnoPoint(v, position, text?)`：画带标签或不带标签的橙色圆点。焦点、几何中心等可能被地球遮挡的点使用 `disableDepthTestDistance: Number.POSITIVE_INFINITY`，强制穿透地表显示。
- `addAnnoLabel(v, position, text)`：单独的文字标签，同样穿透深度测试。

#### 1. 半长轴 $a$（`annotateSemiMajorAxis`）

- **近地点**：近焦点坐标 $(a(1-e),\ 0)$。
- **远地点**：近焦点坐标 $(-a(1+e),\ 0)$。
- **椭圆中心**：椭圆的几何中心并不在地心（地心是一个焦点），两焦点在近焦点坐标中分别是 $(0,0)$ 和 $(-2ae,\ 0)$，因此中心在 $(-ae,\ 0)$。
- 画一条贯穿的虚线"近地点 → 远地点"，再用较粗实线高亮其中"中心到近地点"这一段（长度恰好等于 $a$），在中点处贴标签 `a = xxx km`。

#### 2. 偏心率 $e$（`annotateEccentricity`）

椭圆有两个焦点，地心是其中一个。第二个焦点 $F_2$ 在近焦点坐标 $(-2ae,\ 0)$ 处，椭圆中心在 $(-ae,\ 0)$。焦点到中心的距离 $c = ae$。

- 画一条虚线 $F_1(\text{地心}) \to F_2$。
- 较粗实线高亮 $F_1 \to$ 中心这段（长度 $c = ae$）。
- 分别标注两个焦点和椭圆中心。
- 在椭圆中心上方贴 `c = a·e = xxx km`，在椭圆外侧贴 `e = x.xxx`。

这直观展示了偏心率的定义：**焦距 $c$ 与半长轴 $a$ 的比值**，即

$$
e = \frac{c}{a}
$$

#### 3. 春分点 $\gamma$ / 升交点赤经 $\Omega$（`annotateEquinoxAndRaan`）

- **春分点 $\gamma$**：黄道面与赤道面的一个交点，在惯性系 $X$ 轴方向。代码中用 `Cartesian3.fromElements(lenKm·1000, 0, 0)` 构造一条从地心沿 $X$ 轴射出的虚线射线。
- **升交点**：轨道面从南向北穿越赤道面的那个点，在轨道上对应真近点角 $\nu = -\omega$（近地点在轨道面上 $\omega$ 处，升交点在近地点的"后方" $\omega$ 角）。所以：

$$
\nu_{\text{node}} = -\omega, \qquad
r_{\text{node}} = \frac{a(1-e^2)}{1 + e\cos\nu_{\text{node}}}
$$

升交点的近焦点坐标为 $(r_{\text{node}}\cos\nu_{\text{node}},\ r_{\text{node}}\sin\nu_{\text{node}})$，再通过 `perifocalToFixed` 旋转到惯性系。

- 画一条虚线"地心 → 升交点"。
- 在 **赤道面内**（$z = 0$）构造一段从 $X$ 轴方向到升交点投影方向的圆弧，半径略大于 $r_{\text{node}}$，用多段 polyline 逼近。该圆弧所对的圆心角就是 $\Omega$。圆弧上贴 `Ω = xx°` 标签。

#### 4. 近地点幅角 $\omega$（`annotateArgp`）

在**轨道面内**，从升交点方向量到近地点方向的角度。

- 先复用上面升交点的计算，得到 `nodePoint` 和 `periPoint`。
- 轨道面内任意"幅角 $u$"（从升交点起算）的方向向量：

$$
\mathbf{d}(u) = \mathbf{P}\cos(u - \omega) + \mathbf{Q}\sin(u - \omega)
$$

当 $u = \omega$ 时，$\mathbf{d}(\omega) = \mathbf{P}$，正好指向近地点。
- 对 $k = 0, \ldots, \text{steps}$，令 $u_k = \frac{k}{\text{steps}}\cdot\omega$，计算 $\mathbf{d}(u_k)$ 并乘上圆弧半径（取升交点和近地点的较小距离，再放大 1.08 倍），在轨道面内画出 $\omega$ 角弧。
- 弧中点处贴 `ω = xx°` 标签。

#### 5. 轨道面（`annotateOrbitalPlane`）

直接把 `computeOrbitPoints()` 返回的闭合椭圆顶点交给 `Cesium.PolygonHierarchy`，以半透明橙色填充：

```ts
polygon: {
  hierarchy: new Cesium.PolygonHierarchy(computeOrbitPoints()),
  material: ANNOTATION_COLOR.withAlpha(0.16),
  perPositionHeight: true,   // 关键：轨道面不在椭球面上
  outline: true,
  outlineColor: ANNOTATION_COLOR.withAlpha(0.65),
}
```

**注意**：`perPositionHeight: true` 是必须的。Cesium 的 `polygon` 默认会把顶点投影到椭球面上形成贴地多边形，而轨道面是一个倾斜的、悬浮在空中的平面，必须开启 `perPositionHeight` 才能保持每个顶点的真实高度。

#### 6. 黄道面（`annotateEclipticPlane`）

黄道面是地球绕太阳公转的轨道平面（地心视角），与赤道面夹角约 $\varepsilon \approx 23.439^\circ$（黄赤交角）。两平面的交线就是春分点连线（惯性系 $X$ 轴）。与轨道面不同，黄道面在惯性系中**朝向固定**，不随六根数变化。

本标注共绘制三样东西：半透明黄道面圆盘、黄道与赤道的交线、`黄道面 ε = 23.44°` 文字标签。

##### 6.1 参数

| 参数 | 取值 | 理由 |
| --- | --- | --- |
| $R$ | $\max(1.35a,\ 2R_\oplus)$ | 轨道大时圆盘要包住轨道便于对比；轨道小时也要比地球大一圈才看得见 |
| $\varepsilon$ | $23.439^\circ$（J2000 平均黄赤交角） | 固定物理常数，不做时间演化（实际年变化约 $0.013''$，可忽略） |
| `steps` | $128$ | 仅画轮廓 + 半透明填充，128 段已足够平滑 |

##### 6.2 圆盘的构造：绕 $X$ 轴旋转 $\varepsilon$

先取赤道面（$z=0$ 平面）上半径为 $R$ 的圆：

$$
(x, y, z) = (R\cos t,\ R\sin t,\ 0)
$$

再绕 $X$ 轴旋转 $\varepsilon$：

$$
R_x(\varepsilon) = \begin{pmatrix} 1 & 0 & 0 \\ 0 & \cos\varepsilon & -\sin\varepsilon \\ 0 & \sin\varepsilon & \cos\varepsilon \end{pmatrix}
$$

由于 $z = 0$，代入后得到代码中的构造公式：

$$
x(t) = R\cos t, \qquad
y(t) = R\sin t\cos\varepsilon, \qquad
z(t) = R\sin t\sin\varepsilon
$$

**为什么必须绕 $X$ 轴转？** 因为两平面的交线是春分点连线（$X$ 轴）。旋转时只有旋转轴上的点保持不动，绕 $X$ 轴旋转才能保证交线不变；转完后黄道面仍包含 $X$ 轴，交线自然正确。若误用 $R_y$ 或 $R_z$，交线会被一起转走，几何就错了。

**参数 $t$ 的物理含义是黄经**：

| $t$ | 坐标 | 含义 |
| --- | --- | --- |
| $0^\circ$ | $(R,\ 0,\ 0)$ | 春分点方向（两平面交线端点） |
| $90^\circ$ | $(0,\ R\cos\varepsilon,\ R\sin\varepsilon)$ | 黄经 $90^\circ$，赤纬 $=\varepsilon$（北回归线方向） |
| $180^\circ$ | $(-R,\ 0,\ 0)$ | 秋分点方向（交线另一端） |
| $270^\circ$ | $(0,\ -R\cos\varepsilon,\ -R\sin\varepsilon)$ | 黄经 $270^\circ$（南回归线方向） |

$k=0$ 与 $k=\text{steps}$ 得到同一点，`PolygonHierarchy` 不要求闭合，重复点会被忽略。

##### 6.3 渲染成多边形

```ts
polygon: {
  hierarchy: new Cesium.PolygonHierarchy(disc),
  material: ANNOTATION_COLOR.withAlpha(0.14),
  perPositionHeight: true,
  outline: true,
  outlineColor: ANNOTATION_COLOR.withAlpha(0.6),
}
```

- `perPositionHeight: true` 是**必要条件**：Cesium 的 polygon 默认把顶点当作经纬度投影到椭球面，结果会变成贴地的一圈条带；开启后每个顶点按自身真实高度渲染，才能得到悬空倾斜的圆盘。
- 面用 0.14 透明度、轮廓 0.6：面足够淡，不遮挡地球与轨道；轮廓清晰可读。
- 圆盘会穿过地球内部，被遮挡的部分由深度测试自动裁掉，形成"半个黄道面在地球后面"的自然效果。

##### 6.4 交线与标签

```ts
const half = radiusKm * 1.02 * 1000;
addAnnoLine(v, (-half, 0, 0), (half, 0, 0), true);   // 沿 X 轴的虚线
```

交线沿 $X$ 轴，两端各伸出圆盘边缘 2%，让交线从轮廓里"露出头"，强调它同时属于两个平面。方向与 `annotateEquinoxAndRaan` 中的春分点射线完全一致，两个标注在视觉上可以对上。

标签位置取"$t = 90^\circ$ 方向、半径 0.85 倍"：

$$
(0,\ R\cos\varepsilon,\ R\sin\varepsilon)\times 0.85
$$

三个考虑：

1. $z > 0$，标签浮在轨道平面之上，从常见俯视视角不会被轨道线压住；
2. 不选 $t = 0^\circ$ 是因为那里正好是交线，标签会与虚线打架；
3. 0.85 倍半径使它落在圆盘内部，不会跑到轮廓外悬空。

##### 6.5 数值自检（默认 $a = 12000$ km，$R = 16200$ km）

| $t$ | 计算值 (km) | 检验 |
| --- | --- | --- |
| $0^\circ$ | $(16200,\ 0,\ 0)$ | $z=0$，在赤道面内，是交线端点 ✓ |
| $90^\circ$ | $(0,\ 14863,\ 6444)$ | $\arctan(6444/14863) \approx 23.44^\circ = \varepsilon$ ✓ |
| $180^\circ$ | $(-16200,\ 0,\ 0)$ | $z=0$，交线另一端 ✓ |
| $270^\circ$ | $(0,\ -14863,\ -6444)$ | 与 $90^\circ$ 关于 $z$ 轴对称 ✓ |

只有 $t=0^\circ$ 与 $180^\circ$ 的 $z$ 分量为 0——从数值上验证了"两平面交线恰好是 $X$ 轴"。

##### 6.6 与其它标注的关系

| 标注 | 参照 | 用途 |
| --- | --- | --- |
| 轨道面（`annotateOrbitalPlane`） | 由 $i$、$\Omega$ 决定，随根数变化 | 看轨道所在平面 |
| 黄道面（本方法） | 惯性系固定，只与地球自转轴有关 | 看轨道面相对黄道的倾角 |
| 春分点 / $\Omega$ | $X$ 轴 | 两个面共用的基准线 |

教学落脚点：轨道倾角 $i$ 是相对**赤道面**定义的，而黄道面是太阳系的"自然参考面"。两个面同时摆出，就能直观看出轨道相对黄道倾斜多少——这是太阳同步轨道、黄道面星座等实际任务中比 $i$ 更常用的约束。

---

### 六、赤道面开关（`buildEquatorPlane`）

赤道面是独立于概念标注的一个开关（`showEquatorPlane`），打开后向场景追加两个实体：

1. **半透明圆面**：与黄道面类似的构造方式，但 $\varepsilon = 0$，半径取 $1.35R_\oplus$（略大于地球，方便视觉上看清），`perPositionHeight: true`。
2. **地球表面的赤道圈**：半径恰好等于 $R_\oplus$，用 `PolylineDashMaterialProperty` 画成虚线，`arcType: Cesium.ArcType.NONE`（保持直线段，不拟合为大地测量弧）。

---

### 七、地球透明（`globe.translucency`）

使用 `scene.globe.translucency` 而非隐藏地球（`globe.show = false` 会连同标注一起被裁剪）。透明前后面分别设置：

```
frontFaceAlpha = 0.35   （透明时正面）
backFaceAlpha  = 0.2    （透明时背面）
```

关闭时两值都设为 1.0。这样既保留了 NaturalEarthII 纹理，又能看清地球另一侧的轨道和内部标注。

---

### 八、Cesium Viewer 初始化要点

```ts
const v = new Cesium.Viewer('cesiumContainer', {
  baseLayerPicker: false,
  baseLayer: Cesium.ImageryLayer.fromProviderAsync(
    Cesium.TileMapServiceImageryProvider.fromUrl(
      Cesium.buildModuleUrl('Assets/Textures/NaturalEarthII'),
    ),
  ),
});
```

- 用本地 `NaturalEarthII` TMS 纹理，不需要 Cesium Ion Token。
- `creditContainer` 手动隐藏。
- 首次加载后调用 `buildEntities`（轨道 + 卫星点）→ `rebuildAnnotation`（当前选中的概念标注）→ `focusOrbit`（相机飞到轨道包围球）。

---

### 九、Cesium 坐标系要点

Cesium 内部统一使用**地球固定坐标系（ECEF）** 的 `Cartesian3`，即 **$X$ 轴指向本初子午线与赤道交点，$Z$ 轴指向北极**。代码里没有显式做 ECI → ECEF 转换，是因为本页面不涉及时间演化，六根数给出的轨道在惯性系中是固定的，与 ECEF 无差异（差别在于地球自转角速度，静态演示可以忽略）。坐标单位是**米**，代码里所有六根数和派生量都以 km 计算，构造 `Cartesian3` 时统一乘以 `1000`。

---

### 十、Cesium 常用 Entity 类型一览

| Entity 类型 | 用途 | 关键属性 |
| --- | --- | --- |
| `polyline` | 画轨道线、虚线标注、角度弧 | `positions`, `width`, `material`, `arcType: NONE` |
| `point` | 画焦点、中心、卫星点 | `pixelSize`, `color`, `outline*` |
| `label` | 文字标注 | `text`, `fillColor`, `outline*`, `pixelOffset`, `disableDepthTestDistance` |
| `polygon` | 轨道面、黄道面、赤道面填充 | `hierarchy: PolygonHierarchy(vertices)`, `material`, `perPositionHeight` |
| `PolylineDashMaterialProperty` | 虚线材质 | `color`, `dashLength` |
| `ConstantProperty / ConstantPositionProperty` | 轨道线 / 卫星的位置数据源 | 传入一组 `Cartesian3` 或单个 `Cartesian3` |

---

### 十一、轨道可行校验（`isInvalidOrbit`）

实时判断 `perigeeAlt < 0`，即 $a(1-e) < 6371\ \mathrm{km}$。若不满足，说明轨道椭圆会"穿进地表"，此时左侧面板出现黄色告警。默认参数 $a = 12000,\ e = 0.35$ 的近地点高度约为 $12000 \times 0.65 - 6371 = 1429\ \mathrm{km}$，是一个安全的中圆轨道。

---

### 十二、交互总览

| 交互 | 效果 |
| --- | --- |
| 拖动任意六根数滑块 / 输入框 | 触发 `watch(elements, refreshEntities, { deep: true })`，重算轨道点 + 卫星位置 + 概念标注 |
| 切换"地球透明" | watch 直接操作 `globe.translucency` |
| 切换"赤道面" | watch 追加或移除赤道面相关实体 |
| 切换概念标注 Radio | watch `annotation` → `rebuildAnnotation`，先清旧实体再按新 key 重建 |
| "聚焦轨道" 按钮 | `BoundingSphere.fromPoints(computeOrbitPoints())` + `camera.flyToBoundingSphere`，航向 0、俯仰 −55°、距离包围球半径的 1.6 倍 |
| "重置参数" 按钮 | `Object.assign(elements, DEFAULT_ELEMENTS)` + 重新聚焦 |

---


