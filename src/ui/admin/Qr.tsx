import { useEffect, useState } from 'react';
import { EVENT } from '../../domain/model';
import { publicQueryUrl, QUERY_FILE } from '../../data/queryUrl';
import { Notice, Symbol } from '../shared';

export default function Qr() {
  const [url, setUrl] = useState(() => publicQueryUrl(location.href));
  const [input, setInput] = useState('');
  const [generated, setGenerated] = useState<{ url: string; source: string }>();
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(!url);
  useEffect(() => {
    if (!url) return;
    let active = true;
    void import('qrcode').then(({ default: QRCode }) =>
      QRCode.toDataURL(url, { width: 480, margin: 4, errorCorrectionLevel: 'M' }),
    ).then(source => { if (active) setGenerated({ url, source }); }, () => {
      if (active) setError('二维码生成失败，请检查地址或重试。');
    });
    return () => { active = false; };
  }, [url]);
  const ready = generated?.url === url ? generated : undefined;
  return <section className="panel qr-panel">
    <div className="panel-heading"><div><h2>桌号查询二维码</h2><p>二维码链接只包含查询页面地址。</p></div></div>
    {!url && <Notice kind="warning">当前运行在本地或非公网地址。请填写 GitHub Pages 网站首页的 HTTPS 地址后生成二维码。</Notice>}
    {editing ? <form className="qr-form" onSubmit={event => {
      event.preventDefault();
      const next = publicQueryUrl(input.trim());
      if (!next) { setError('请输入公开的 HTTPS 网站地址。'); return; }
      setError(''); setUrl(next); setEditing(false);
    }}><label className="field">部署首页地址<input placeholder="https://你的账号.github.io/仓库名/" value={input} onChange={event => setInput(event.target.value)} required /></label>
      <button className="button" type="submit">生成二维码</button>{url && <button type="button" className="button secondary" onClick={() => { setEditing(false); setError(''); }}>取消</button>}
    </form> : <div className="toolbar"><button className="button secondary" onClick={() => { setInput(new URL('.', url).href); setEditing(true); }}>修改部署地址</button>
      <a className="button secondary" href={'./' + QUERY_FILE} target="_blank" rel="noopener">打开本机查询页</a></div>}
    {error && <Notice kind="error">{error}</Notice>}
    {ready && <>
      <div className="qr-print-target">
        <span className="query-icon"><Symbol type="qr" size={28} /></span>
        <p>{EVENT}</p><h3>扫码查询桌号</h3>
        <img src={ready.source} width={240} height={240} alt="桌号查询二维码" />
        <p>打开后输入报名时使用的姓名</p>
        <a className="qr-url" href={ready.url} target="_blank" rel="noopener">{ready.url}</a>
      </div>
      <div className="toolbar"><a className="button" href={ready.source} download="nankai-table-lookup.png">下载二维码 PNG</a>
        <button className="button secondary" onClick={() => window.print()}>打印二维码</button></div>
    </>}
    <Notice>手机可打开已发布的查询页面。演示数据保存在各自浏览器中，手机与工作人员设备之间没有数据同步。</Notice>
  </section>;
}
