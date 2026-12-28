import{_ as c}from"./BasicForm.vuevuetypescriptsetuptruelang-CZEmH5Tn.js";import"./BasicForm.vuevuetypestyleindex0lang-Cd6gWEyW.js";import"./componentMap-C4iE7mgC.js";import{C as d,j as f}from"./entry/index-B73XqS3l.js";import{P as _}from"./index-Bk4b_t-k.js";import{M as i,C as a}from"./index-CL8R92Cf.js";import{d as g,Z as C,a6 as b,a7 as n,k as s,u as o,l as p}from"./vue-oxgZ8eSV.js";import"./FormItem.vuevuetypescriptlang-CzG2OqRw.js";import"./helper-Czj7Uy5K.js";import"./antd-p00A7cQ9.js";import"./index-DuYzwsGE.js";import"./useWindowSizeFn-DM_JhnAP.js";import"./useFormItem-CcxxhEpS.js";import"./RadioButtonGroup.vuevuetypescriptsetuptruelang-bGnS-sOc.js";import"./index-BT8tKOta.js";import"./uuid-D0SLUWHI.js";import"./useSortable-DxUgbqUs.js";import"./useModal-BNVmLQih.js";import"./download-ouFVEFHf.js";import"./base64Conver-sUr-KUg7.js";import"./index-C3zaaKYR.js";import"./IconPicker.vuevuetypescriptsetuptruelang-Dgs-GJZU.js";import"./copyTextToClipboard-C-HRUR2G.js";import"./index-Bf7mhVuC.js";import"./index-CyCM7QZ1.js";import"./useContentViewHeight-DHn3i9qo.js";import"./onMountedOrActivated-CuLW6RxN.js";const G=g({__name:"Editor",setup(h){const m=[{field:"title",component:"Input",label:"title",defaultValue:"标题",rules:[{required:!0}]},{field:"JSON",component:"Input",label:"JSON",defaultValue:`{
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
