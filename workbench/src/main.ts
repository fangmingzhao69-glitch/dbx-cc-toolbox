import {createApp} from 'vue'
import App from './App.vue'
import ResultView from './ResultView.vue'
import {host} from './host'

async function start(){
  await host?.ready
  if(host?.contributionId==='com.cctoolbox.jsongrid.result'){
    createApp(ResultView).mount('#app')
  }else createApp(App).mount('#app')
}
void start().catch(()=>{document.getElementById('app')!.textContent='无法连接 DBX，请重新打开插件。'})
