export async function call(method, ...args) {
  const r = await window.inkgit.invoke(method, args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

export const git = (name, connId, repo, ...args) => call('git:' + name, connId, repo, ...args);
