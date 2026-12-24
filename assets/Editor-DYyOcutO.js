import{_ as c}from"./BasicForm.vuevuetypescriptsetuptruelang-B9hLihBf.js";import"./BasicForm.vuevuetypestyleindex0lang-dnQRV93d.js";import"./componentMap-Damph8WH.js";import{C as d,j as f}from"./entry/index-D0vSQ0i1.js";import{P as _}from"./index-DqKIe8Nr.js";import{M as i,C as a}from"./index-Cs_5mJux.js";import{d as g,Z as C,a6 as b,a7 as n,k as s,u as o,l as p}from"./vue-oxgZ8eSV.js";import"./FormItem.vuevuetypescriptlang-CiQkg96o.js";import"./helper-B1bEK-RU.js";import"./antd-D6_mcGi0.js";import"./index-BK0IWKIR.js";import"./useWindowSizeFn-l7oowlv3.js";import"./useFormItem-BWxUrium.js";import"./RadioButtonGroup.vuevuetypescriptsetuptruelang-BJrS0RWT.js";import"./index-CLTyZBn2.js";import"./uuid-D0SLUWHI.js";import"./useSortable-ArDXE6hG.js";import"./useModal-CTd1_Eua.js";import"./download-BmZAEDsl.js";import"./base64Conver-sUr-KUg7.js";import"./index-BlxAtMKp.js";import"./IconPicker.vuevuetypescriptsetuptruelang-BUa-felN.js";import"./copyTextToClipboard-SMMcVITQ.js";import"./index-BngTi2ti.js";import"./index-C6BUR7fK.js";import"./useContentViewHeight-CNIm9Kgd.js";import"./onMountedOrActivated-CuLW6RxN.js";const G=g({__name:"Editor",setup(h){const m=[{field:"title",component:"Input",label:"title",defaultValue:"标题",rules:[{required:!0}]},{field:"JSON",component:"Input",label:"JSON",defaultValue:`{
        "name":"BeJson",
        "url":"http://www.xxx.com",
        "page":88,
        "isNonProfit":true,"
        address:{ 
            "street":"科技园路.",
            "city":"江苏苏州",
            "country":"中国"
        },
}`,rules:[{required:!0,trigger:"blur"}],render:({model:e,field:t})=>p(a,{value:e[t],mode:i.JSON,onChange:r=>{e[t]=r},config:{tabSize:10}})},{field:"PYTHON",component:"Input",label:"PYTHON",defaultValue:`def functionname( parameters ):
   "函数_文档字符串"
   function_suite
   return [expression]`,rules:[{required:!0,trigger:"blur"}],render:({model:e,field:t})=>p(a,{value:e[t],mode:i.PYTHON,onChange:r=>{e[t]=r}})}],{createMessage:u}=f();function l(e){u.success("click search,values:"+JSON.stringify(e))}return(e,t)=>(C(),b(o(_),{title:"代码编辑器组件嵌入Form示例"},{default:n(()=>[s(o(d),{title:"代码编辑器组件"},{default:n(()=>[s(o(c),{labelWidth:100,schemas:m,actionColOptions:{span:24},baseColProps:{span:24},onSubmit:l})]),_:1})]),_:1}))}});export{G as default};
