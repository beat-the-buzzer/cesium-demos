/**
 * Plop 脚手架配置
 *
 * 用法：
 *   npx plop              # 交互式选择生成器
 *   npx plop cesium-view  # 直接进入 Cesium 示例生成器
 *
 * 生成器以 src/views/cesium/basic/first.vue 为模板。
 * 只需回答两个问题：模块分类（app / basic）与模块名称。
 */
export default function (plop) {
  plop.setGenerator('cesium-view', {
    description: '生成一个新的 Cesium 示例页面',
    prompts: [
      {
        type: 'list',
        name: 'category',
        message: '选择模块分类：',
        choices: [
          { name: 'basic（基础属性）', value: 'basic' },
          { name: 'app（应用 Demo）', value: 'app' },
        ],
        default: 'basic',
      },
      {
        type: 'input',
        name: 'name',
        message: '输入模块名称（小写字母/数字/中划线，如 satellite-tle）：',
        validate: (value) => {
          if (!value) return '模块名称不能为空';
          if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
            return '请使用小写字母、数字和中划线，例如 satellite-tle';
          }
          return true;
        },
      },
    ],
    actions: [
      {
        type: 'add',
        path: 'src/views/cesium/{{category}}/{{name}}.vue',
        templateFile: 'plop-templates/cesium-view.vue.hbs',
        skipIfExists: true,
      },
      {
        type: 'add',
        path: 'src/api/demo/cesium/{{category}}/{{name}}.ts',
        templateFile: 'plop-templates/api.ts.hbs',
        skipIfExists: true,
      },
      () =>
        '提示：如需要访问页面，请再到 src/router/routes/modules/demo/cesium.ts 中注册路由。',
    ],
  });
}
