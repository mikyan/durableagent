import {Component,lazy,Suspense,useEffect,useState,useMemo,useCallback,type ReactNode,type ComponentType} from 'react';
import type {ExtensionCatalog} from '../../runtime/src/extension-protocol';
import {builtInUiExtensions} from './extensions';
import type {TimelineClient} from './extensions/timeline';
import './extensions.css';
export class ExtensionBoundary extends Component<{id:string;children:ReactNode;onFailure?:()=>void},{failed:boolean}>{
 state={failed:false};static getDerivedStateFromError(){return {failed:true};}
 componentDidCatch(){this.props.onFailure?.();}
 render(){return this.state.failed?<p role="alert">扩展 {this.props.id} 的页面加载失败，请关闭后重试。会话不受影响。</p>:this.props.children;}
}
function MountSignal({onMount,children}:{onMount:()=>void;children:ReactNode}){useEffect(onMount,[onMount]);return children;}
export function ExtensionPage({client,conversationId,timelineLoader=builtInUiExtensions.timeline.load}:{client?:TimelineClient;conversationId?:string;timelineLoader?:()=>Promise<{default:ComponentType<any>}>}){
 const [catalog,setCatalog]=useState<ExtensionCatalog>(),[error,setError]=useState<string>(),[timeline,setTimeline]=useState(false);
 const [mount,setMount]=useState<'loading'|'mounted'|'failed'>('loading');const Timeline=useMemo(()=>lazy(timelineLoader),[timelineLoader]);
 const mounted=useCallback(()=>{setMount('mounted');},[]),failed=useCallback(()=>{setMount('failed');},[]);
 useEffect(()=>{let active=true;setCatalog(undefined);setError(undefined);setTimeline(false);if(client)void client.request<ExtensionCatalog>('extensions.get',conversationId?{id:conversationId}:{}).then(value=>{if(active)setCatalog(value);},reason=>{if(active)setError(reason.message??'扩展状态暂不可用');});else setError('已断开连接');return()=>{active=false;};},[client,conversationId]);
 return <div className="extension-page" data-testid="extension-page"><p>这里列出应用自带的扩展。打开或关闭页面不会影响 Agent 运行。</p>
  {conversationId&&<p>当前会话 ID：<code data-testid="extension-conversation-id">{conversationId}</code></p>}
  {error&&<p role="alert">{error}</p>}
  <div className="extension-catalog">{catalog?.items.map(item=><section key={item.descriptor.id} data-extension-id={item.descriptor.id}>
   <h2>{item.descriptor.title}</h2><p>已打包 · {item.descriptor.id}</p>
   <p>{item.agent.state==='not-provided'?'不需要 Agent 部分':item.agent.state==='unavailable'?'Agent 部分不可用':`SDK 已安装：${item.agent.name}`}</p>
   {item.agent.state==='installed'&&<p>{item.agent.selected===undefined?'选择一个会话后可查看':item.agent.selected?'当前会话已选择':'当前会话未选择'}</p>}
   <p>{item.ui.state==='not-provided'?'没有页面':item.descriptor.id==='timeline'&&timeline?mount==='mounted'?'已打开':mount==='failed'?'加载失败':'加载中…':'未打开'}</p>
   {item.descriptor.id==='timeline'&&item.ui.state==='packaged'&&<button data-testid="toggle-timeline" disabled={!conversationId||!client} onClick={()=>{setMount('loading');setTimeline(value=>!value);}}>{timeline?'关闭时间线':'打开时间线'}</button>}
  </section>)}</div>
  {timeline&&conversationId&&client&&<ExtensionBoundary key={conversationId} id="timeline" onFailure={failed}><Suspense fallback={<p role="status">正在加载时间线…</p>}><MountSignal onMount={mounted}><Timeline client={client} conversationId={conversationId}/></MountSignal></Suspense></ExtensionBoundary>}
 </div>;
}
