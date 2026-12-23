import React, { createContext, useContext, useState, useCallback, useEffect, useRef, useLayoutEffect, useMemo } from 'react';
import Icon from './icons.jsx';

const UICtx = createContext(null);
export const useUI = () => useContext(UICtx);

export function Modal({ title, width = 460, children, footer, onClose }) {
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="modal-backdrop">
      <div className="modal" style={{ width }}>
        <div className="modal-title">
          <span>{title}</span>
          <button className="icon-btn" onClick={onClose}><Icon name="x" size={14} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

const optValue = (o) => (o && typeof o === 'object' ? o.value : o ?? '');
const optLabel = (o) => (o && typeof o === 'object' ? o.label : o);

function Field({ f, value, onChange, autoFocus }) {
  if (f.type === 'checkbox') {
    return (
      <label className="checkbox">
        <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> {f.label}
      </label>
    );
  }
  let input;
  if (f.type === 'select') {
    input = (
      <select value={value} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus}>
        {f.options.map((o) => <option key={optValue(o)} value={optValue(o)}>{optLabel(o)}</option>)}
      </select>
    );
  } else if (f.type === 'textarea') {
    input = <textarea rows={f.rows || 4} value={value} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} />;
  } else {
    input = <input type={f.type || 'text'} value={value} placeholder={f.placeholder} spellCheck={false} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} />;
  }
  return (
    <label className="field">
      <span>{f.label}</span>
      {input}
      {f.hint && <small>{f.hint}</small>}
    </label>
  );
}

function FormDialog({ opts, close }) {
  const [vals, setVals] = useState(() => {
    const v = {};
    for (const f of opts.fields) {
      v[f.name] = f.default ?? (f.type === 'checkbox' ? false : f.type === 'select' ? optValue(f.options[0]) : '');
    }
    return v;
  });
  const missing = opts.fields.some((f) => f.required && !String(vals[f.name] ?? '').trim());
  const submit = (e) => {
    e?.preventDefault();
    if (!missing) close(vals);
  };
  return (
    <Modal
      title={opts.title}
      width={opts.width}
      onClose={() => close(null)}
      footer={<>
        <button className="btn" onClick={() => close(null)}>取消</button>
        <button className={'btn ' + (opts.danger ? 'danger' : 'primary')} disabled={missing} onClick={submit}>{opts.okText || '确定'}</button>
      </>}
    >
      <form onSubmit={submit} className="form">
        {opts.message && <p className="form-message">{opts.message}</p>}
        {opts.fields.map((f, i) => (
          <Field key={f.name} f={f} value={vals[f.name]} autoFocus={i === 0}
            onChange={(v) => setVals((s) => ({ ...s, [f.name]: v }))} />
        ))}
        <button type="submit" style={{ display: 'none' }} />
      </form>
    </Modal>
  );
}

function ConfirmDialog({ opts, close }) {
  return (
    <Modal
      title={opts.title || '确认'}
      onClose={() => close(false)}
      footer={<>
        <button className="btn" onClick={() => close(false)}>取消</button>
        <button className={'btn ' + (opts.danger ? 'danger' : 'primary')} autoFocus onClick={() => close(true)}>{opts.okText || '确定'}</button>
      </>}
    >
      <p className="form-message">{opts.message}</p>
    </Modal>
  );
}

function ContextMenu({ menu, onClose }) {
  const ref = useRef();
  const [pos, setPos] = useState({ left: menu.x, top: menu.y });
  useLayoutEffect(() => {
    const r = ref.current.getBoundingClientRect();
    setPos({
      left: Math.max(4, Math.min(menu.x, window.innerWidth - r.width - 4)),
      top: Math.max(4, Math.min(menu.y, window.innerHeight - r.height - 4)),
    });
  }, [menu]);
  useEffect(() => {
    const h = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('mousedown', h);
    window.addEventListener('keydown', k);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('mousedown', h);
      window.removeEventListener('keydown', k);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);
  return (
    <div className="context-menu" ref={ref} style={pos} onContextMenu={(e) => e.preventDefault()}>
      {menu.items.filter(Boolean).map((it, i) => it === '-'
        ? <div key={i} className="menu-sep" />
        : (
          <div key={i} className={'menu-item' + (it.danger ? ' danger' : '') + (it.disabled ? ' disabled' : '')}
            onClick={() => { if (it.disabled) return; onClose(); it.onClick?.(); }}>
            {it.label}
          </div>
        ))}
    </div>
  );
}

export function UIProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [modal, setModal] = useState(null);
  const [menu, setMenu] = useState(null);

  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((msg, type = 'info', timeout) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-4), { id, msg, type }]);
    setTimeout(() => dismiss(id), timeout ?? (type === 'error' ? 10000 : 4000));
  }, [dismiss]);

  const form = useCallback((opts) => new Promise((resolve) => setModal({ kind: 'form', opts, resolve })), []);
  const confirm = useCallback((message, opts = {}) => new Promise((resolve) => setModal({ kind: 'confirm', opts: { message, ...opts }, resolve })), []);
  const custom = useCallback((render) => new Promise((resolve) => setModal({ kind: 'custom', render, resolve })), []);
  const showMenu = useCallback((e, items) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, items });
  }, []);
  const closeMenu = useCallback(() => setMenu(null), []);

  const close = useCallback((v) => {
    setModal((m) => { m?.resolve(v); return null; });
  }, []);

  const value = useMemo(() => ({ toast, form, confirm, custom, showMenu }), [toast, form, confirm, custom, showMenu]);

  return (
    <UICtx.Provider value={value}>
      {children}
      {modal?.kind === 'form' && <FormDialog opts={modal.opts} close={close} />}
      {modal?.kind === 'confirm' && <ConfirmDialog opts={modal.opts} close={close} />}
      {modal?.kind === 'custom' && modal.render(close)}
      {menu && <ContextMenu menu={menu} onClose={closeMenu} />}
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={'toast ' + t.type} onClick={() => dismiss(t.id)}>{t.msg}</div>
        ))}
      </div>
    </UICtx.Provider>
  );
}
