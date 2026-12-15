import{_ as c}from"./BasicForm.vue_vue_type_script_setup_true_lang-Cvh5drxZ.js";import"./BasicForm.vue_vue_type_style_index_0_lang-2Ke6cYCU.js";import"./componentMap-BYpbTVRL.js";import{C as d,b as f}from"./entry/index-BVjPBlz3.js";import{P as _}from"./index-DQwlA1yr.js";import{M as i,C as a}from"./index-BTPyiriM.js";import{d as g,Z as b,a6 as C,a7 as n,k as s,u as o,l as p}from"./vue-oxgZ8eSV.js";import"./FormItem.vue_vue_type_script_lang-DO53823S.js";import"./helper-CPBZ81CL.js";import"./antd-sBGJop0o.js";import"./index-SiBuQ6eU.js";import"./useWindowSizeFn-B0RL-W6_.js";import"./useFormItem-Djf9HQUt.js";import"./RadioButtonGroup.vue_vue_type_script_setup_true_lang-Bq-_cwXL.js";import"./index-BL9h5Lwz.js";import"./uuid-D0SLUWHI.js";import"./useSortable-CheVXCon.js";import"./useModal-DZ1jULvC.js";import"./download-DENKqjvq.js";import"./base64Conver-sUr-KUg7.js";import"./index-BRcvPIde.js";import"./IconPicker.vue_vue_type_script_setup_true_lang-Dtt7TUH-.js";import"./copyTextToClipboard-CCd-O37i.js";import"./index-C6gBWYE4.js";import"./index-6Cwo184o.js";import"./useContentViewHeight-1zOXnXlq.js";import"./onMountedOrActivated-CuLW6RxN.js";const G=g({__name:"Editor",setup(h){const m=[{field:"title",component:"Input",label:"title",defaultValue:"标题",rules:[{required:!0}]},{field:"JSON",component:"Input",label:"JSON",defaultValue:`{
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
   return [expression]`,rules:[{required:!0,trigger:"blur"}],render:({model:e,field:t})=>p(a,{value:e[t],mode:i.PYTHON,onChange:r=>{e[t]=r}})}],{createMessage:u}=f();function l(e){u.success("click search,values:"+JSON.stringify(e))}return(e,t)=>(b(),C(o(_),{title:"代码编辑器组件嵌入Form示例"},{default:n(()=>[s(o(d),{title:"代码编辑器组件"},{default:n(()=>[s(o(c),{labelWidth:100,schemas:m,actionColOptions:{span:24},baseColProps:{span:24},onSubmit:l})]),_:1})]),_:1}))}});export{G as default};
