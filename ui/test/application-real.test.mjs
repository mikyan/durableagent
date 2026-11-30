// @vitest-environment jsdom
// The wire is the platform boundary; Application, SDK, SQLite and UI implementations are real.
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {createElement} from 'react';
import {expect,it} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {Application} from '../../runtime/dist/application.js';
import {validationConfiguration} from '../../runtime/dist/application-validation.js';
import {App} from '../src/App';
import {InputPlatform} from './input-platform';
import {ApplicationClient} from '../src/client';
import {ConversationController} from '../src/controller';

it('the registered real application enables React create/send and reopens the same SQLite history without another model request',async()=>{
  const temporaryRoot=resolve(tmpdir());
  const directory=await mkdtemp(join(temporaryRoot,'durable-ui-contract-'));
  let modelRequests=0;const native=new InputPlatform();
  const options={inputs:native,sends:native,path:join(directory,'application.sqlite'),...validationConfiguration({requested:()=>modelRequests++})};
  let app=new Application(options);
  const preferences=new Map();
  const connect=()=>new ConversationController(()=>{
    const client=new ApplicationClient({postMessage:json=>{
      const request=JSON.parse(json);if(request.method.startsWith('input.')){void native.handle(request).then(response=>client.receive(response));return;}
      void app.request(request,event=>client.receive(event)).then(response=>client.receive(response));
    }});return client;
  },{get:key=>preferences.get(key)??null,set:(key,value)=>preferences.set(key,value)});
  let controller;
  try{
    await app.start();controller=connect();render(createElement(App,{controller}));
    const create=await screen.findByRole('button',{name:'新建会话'});
    await waitFor(()=>expect(create.disabled).toBe(false));
    fireEvent.click(create);
    const input=await screen.findByRole('textbox',{name:'消息'});
    await waitFor(()=>expect(input.disabled).toBe(false));
    fireEvent.change(input,{target:{value:'只接受一次的真实核心输入'}});
    fireEvent.click(screen.getByRole('button',{name:'发送消息'}));
    await waitFor(()=>expect(screen.getByTestId('conversation-status').getAttribute('data-phase')).toBe('done'),{timeout:10000});
    expect(screen.getByText('你好🌍')).toBeTruthy();
    const originalId=controller.snapshot().activeId;
    expect(modelRequests).toBe(1);
    cleanup();controller.dispose();await app.close();
    app=new Application(options);await app.start();controller=connect();render(createElement(App,{controller}));
    expect(await screen.findByText('只接受一次的真实核心输入')).toBeTruthy();
    expect(await screen.findByText('你好🌍')).toBeTruthy();
    expect(controller.snapshot().activeId).toBe(originalId);
    expect(controller.snapshot().conversations).toHaveLength(1);
    expect(controller.snapshot().history).toHaveLength(2);
    expect(modelRequests).toBe(1);
  }finally{
    cleanup();controller?.dispose();await app.close();
    if(!resolve(directory).startsWith(temporaryRoot+sep)||!directory.includes('durable-ui-contract-'))throw new Error('Unsafe temporary cleanup target');
    await rm(directory,{recursive:true,force:true});
  }
},20000);

it('repairs a lost native ACK through the real SDK receipt without resubmission or clearing a newer draft',async()=>{
  const temporaryRoot=resolve(tmpdir()),directory=await mkdtemp(join(temporaryRoot,'durable-ui-ack-'));
  const native=new InputPlatform(),wire=[];let modelRequests=0,loseAck=true;
  const confirm=native.confirmAdmission;native.confirmAdmission=async(...args)=>{if(loseAck){loseAck=false;throw Error('Synthetic lost native ACK');}return confirm(...args);};
  const app=new Application({inputs:native,sends:native,path:join(directory,'application.sqlite'),...validationConfiguration({requested:()=>modelRequests++})});
  const controller=new ConversationController(()=>{
    const client=new ApplicationClient({postMessage:json=>{
      const request=JSON.parse(json);wire.push(request);
      if(request.method.startsWith('input.')){void native.handle(request).then(response=>client.receive(response));return;}
      void app.request(request,event=>client.receive(event)).then(response=>client.receive(response));
    }});return client;
  });
  try{
    await app.start();render(createElement(App,{controller}));fireEvent.click(await screen.findByRole('button',{name:'新建会话'}));
    const input=await screen.findByRole('textbox',{name:'消息'});await waitFor(()=>expect(input.disabled).toBe(false));
    fireEvent.change(input,{target:{value:'相同正文也必须分次'}});fireEvent.click(screen.getByRole('button',{name:'发送消息'}));
    await waitFor(()=>expect(screen.getByTestId('conversation-status').getAttribute('data-phase')).toBe('done'),{timeout:10000});
    const repair=await screen.findByRole('button',{name:'同步发送状态'}),first=[...native.intents.values()][0];
    expect(first.delivery).toBe('uncertain');expect(first.receipt).toBeUndefined();expect(modelRequests).toBe(1);
    fireEvent.change(input,{target:{value:'确认晚到之前的新草稿'}});await waitFor(()=>expect(native.read(first.id).text).toBe('确认晚到之前的新草稿'));
    fireEvent.click(repair);await waitFor(()=>expect(native.intents.get(first.intentId).delivery).toBe('acknowledged'));
    expect(input.value).toBe('确认晚到之前的新草稿');expect(native.read(first.id).text).toBe('确认晚到之前的新草稿');expect(modelRequests).toBe(1);
    expect(wire.filter(request=>request.method==='send').map(request=>request.payload)).toEqual([{intentId:first.intentId},{intentId:first.intentId}]);
    expect(wire.some(request=>request.method==='sendStatus')).toBe(true);expect(controller.snapshot().history.filter(message=>message.role==='user')).toHaveLength(1);
    fireEvent.change(input,{target:{value:'相同正文也必须分次'}});fireEvent.click(screen.getByRole('button',{name:'发送消息'}));
    await waitFor(()=>expect(controller.snapshot().history.filter(message=>message.role==='assistant')).toHaveLength(2),{timeout:10000});
    expect(modelRequests).toBe(2);expect(native.intents.size).toBe(2);expect(new Set([...native.intents.keys()]).size).toBe(2);
  }finally{
    cleanup();controller.dispose();await app.close();
    if(!resolve(directory).startsWith(temporaryRoot+sep)||!directory.includes('durable-ui-ack-'))throw Error('Unsafe temporary cleanup target');
    await rm(directory,{recursive:true,force:true});
  }
},20000);
