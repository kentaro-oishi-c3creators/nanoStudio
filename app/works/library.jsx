'use client';
import { useEffect, useState } from 'react';
import { assetBase } from '../../src/asset-base.js';
import { currentSyncCode, disconnectLibrary, newSyncCode, readLibrary, saveWork, syncLibrary } from '../../src/library.js';

export default function Library() {
  const [works,setWorks] = useState([]);
  const [connected,setConnected] = useState(false);
  const [code,setCode] = useState('');
  const [shown,setShown] = useState(false);
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const [filter,setFilter] = useState('all');

  function reload() { setWorks(readLibrary().sort((a,b)=>b.updated-a.updated)); }
  useEffect(()=>{
    try {
      reload();
      if(currentSyncCode()){
        setConnected(true);
        syncLibrary().then(()=>{reload();setMessage('同期しました。');}).catch(showError);
      }
    } catch (error) { showError(error); }
  },[]);
  function showError(error) { setMessage(error.message || '保存を確認できませんでした。'); }
  async function synchronize(value, linking) {
    setBusy(true);
    setMessage('同期中…');
    try {
      await syncLibrary(value, linking);
      reload();
      setConnected(true);
      setCode('');
      setMessage('この端末とクラウドで同期しました。');
    } catch(error) { showError(error); }
    finally { setBusy(false); }
  }
  async function changeCompletion(work) {
    try {
      saveWork({id:work.id,complete:!work.complete});
      reload();
      if (connected) await synchronize(currentSyncCode(),false);
    } catch(error) { showError(error); }
  }

  const visible = works.filter(work=>filter==='all'||Boolean(work.complete)===(filter==='complete'));
  return <main className="library-page">
    <h1>マイ作品</h1>
    <div className="library-top"><a className="portal-button" href={assetBase+'studio/'}>作業台を開く →</a>
      <label>表示 <select value={filter} onChange={event=>setFilter(event.target.value)}>
        <option value="all">すべて</option><option value="draft">制作中</option><option value="complete">完成</option>
      </select></label></div>
    <section className="library-sync" aria-label="端末間同期">
      <h2>別のPCで続きをつくる</h2>
      <p>同期キーは作品を開くための合鍵です。同じキーを別のPCで入力すると、この端末の作品と同期します。</p>
      {connected ? <div className="library-top">
        <button disabled={busy} onClick={()=>synchronize(currentSyncCode(),false)}>今すぐ同期</button>
        <button onClick={()=>setShown(!shown)}>{shown?'キーを隠す':'同期キーを見る'}</button>
        <button disabled={busy} onClick={()=>{disconnectLibrary();setConnected(false);setShown(false);setMessage('この端末で同期を解除しました。');}}>同期を解除</button>
      </div> : <form onSubmit={event=>{event.preventDefault();synchronize(code,true);}}>
        <button type="button" disabled={busy} onClick={()=>{setShown(true);synchronize(newSyncCode(),true);}}>同期キーを作る</button>
        <label>既存キー <input type="password" value={code} onChange={event=>setCode(event.target.value)} autoComplete="off" /></label>
        <button type="submit" disabled={busy||!code}>接続</button>
      </form>}
      {connected && shown && <input className="sync-code" aria-label="同期キー" readOnly value={currentSyncCode()} onFocus={event=>event.target.select()}/>}
      <p role="status">{message}</p>
    </section>
    {visible.length===0 && <p>この一覧は空です。作業台の「マイ作品に保存」から作品を登録できます。</p>}
    <div className="portal-picks">{visible.map(work=><article key={work.id} className="saved-card">
      {work.thumbnail ? <img src={work.thumbnail} alt="" width="240" height="132"/> : <div className="saved-art" aria-hidden="true">▦</div>}
      <h2>{work.model.name}</h2><p>{work.model.blocks.length}ピース · {work.complete?'完成':'制作中'}</p>
      {work.mode==='guide' && <p>ガイド {work.step} / {work.model.blocks.length}ピース</p>}
      <div><a href={assetBase+'studio/?work='+work.id}>続きを開く →</a>
      <button onClick={()=>changeCompletion(work)}>{work.complete?'制作中に戻す':'完成にする'}</button></div>
    </article>)}</div>
  </main>;
}
