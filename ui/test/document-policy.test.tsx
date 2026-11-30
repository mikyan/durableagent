// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {cleanup,render,screen,fireEvent,waitFor} from '@testing-library/react';
import {DocumentsPanel} from '../src/extensions/documents';
import {FileChangesPanel} from '../src/extensions/file-changes';

it('displays cached metadata and resumes only the fixed pending Provider observation',async()=>{
 const id='a'.repeat(64),calls:any[]=[];
 const waiting={protocol:1,resourceId:id,namespace:'saf:'+id,source:'saf',original:true,uri:'content://fixture/document/original',displayName:'原文件',mimeType:'application/octet-stream',providerFlags:0,networkAccess:'unknown',availability:'unavailable',freshness:'not-observed',reason:'省流等待',grant:{read:true,write:true,persistedRead:true,persistedWrite:true},observation:{executionId:'fixed-observation',requestDigest:'b'.repeat(64),period:7,phase:'waiting'}};
 const client:any={request:async(method:string,payload:any)=>{calls.push({method,payload});if(method==='document.list')return {resources:[waiting],nextCursor:null};if(method==='document.resumeObservation')return {...waiting,displayName:'observed.txt',availability:'available',freshness:'observed',observedAt:1,observation:{...waiting.observation,phase:'terminal'}};throw Error('Unexpected action');}};
 try{render(<DocumentsPanel client={client}/>);const panel=screen.getByText(/^手机文件/).closest('details')!;panel.open=true;fireEvent(panel,new Event('toggle'));
  await screen.findByText('省流模式下暂停了：读取这个文件可能需要联网。');fireEvent.click(screen.getByRole('button',{name:'允许这一次'}));
  await screen.findByText('observed.txt');expect(calls).toEqual([{method:'document.list',payload:{}},{method:'document.resumeObservation',payload:{resourceId:id,operationId:'fixed-observation',requestDigest:'b'.repeat(64),period:7}}]);
  expect(screen.getByText(/上次检查时的状态/)).toBeTruthy();expect(screen.queryByRole('button',{name:'允许这一次'})).toBeNull();
 }finally{cleanup();}
});

it('keeps original scope unconfirmed while explicitly granting only its fixed verification observation',async()=>{
 const resourceId='a'.repeat(64),requestDigest='b'.repeat(64),calls:any[]=[];
 const row={operationId:'write',executionId:null,bindingId:'binding',path:'content://fixture/document/original',namespace:'saf:'+resourceId,resourceId,requestDigest,sequence:2,original:true,state:'unknown',scopeConfirmed:false,diff:{available:false,reason:'unconfirmed'}};
 const observation={executionId:'verify-once',requestDigest:'c'.repeat(64),period:9,phase:'waiting'};
 const client:any={request:async(method:string,payload:any)=>{calls.push({method,payload});if(method==='files.list')return {changes:[],nextCursor:null,documents:{changes:[row],limited:false},untrackedExecutions:[],untrackedLimited:false};
  return {...row,protocol:1,uri:row.path,verification:method==='document.verify'?{status:'waiting',reasonCode:'DATA_SAVER_WAIT',observation}:{status:'read',observedAt:123,currentDigest:'d'.repeat(64),byteLength:4,matchesExpected:false,matchesContent:true,observation:{...observation,phase:'terminal'}}};}};
 try{render(<FileChangesPanel controller={{extensionClient:client} as any} state={{activeId:'chat',status:{phase:'ready'}} as any}/>);fireEvent.click(screen.getByRole('button',{name:'查看文件变更'}));await screen.findByText('结果待确认');fireEvent.click(screen.getByRole('button',{name:'检查文件内容'}));
  fireEvent.click(await screen.findByRole('button',{name:'允许这一次'}));await screen.findByText('文件内容就是这次写入的结果（命令可能仍在收尾）。');expect(screen.queryByText('已修改')).toBeNull();
  expect(calls.at(-1)).toEqual({method:'document.resumeVerification',payload:{operationId:'write',observationId:'verify-once',requestDigest:'c'.repeat(64),period:9}});
 }finally{cleanup();}
});
