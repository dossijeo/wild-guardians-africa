// send serializes a campaign-worker command and resolves its decoded WGP1 JSON.
// A fresh snapshot and an ephemeral tutorial profile are mandatory.
export async function tutorialSession(send, snapshot, en = false) {
  if (typeof send !== 'function' || typeof snapshot !== 'string' || !snapshot || typeof en !== 'boolean')
    throw new TypeError('Expected send, snapshot string and boolean language');
  async function request(command) {
    const r = await send(command);
    if (!r || typeof r !== 'object' || r.error) throw Error(String(r?.error || 'Invalid campaign reply'));
    if (r.note) throw Error('Campaign rejected ' + command.action + ': ' + r.note);
    if (!r.tutorial || !Array.isArray(r.tutorial.profileRecords)) throw Error('Missing tutorial projection');
    return r;
  }
  function reading(r, id) {
    const p = r.tutorial.presentation;
    if (!p || p.id !== id || !p.reading || typeof p.text !== 'string' || !p.text.trim())
      throw Error('Expected tutorial reading ' + id);
    return p;
  }
  const start = await request(
      {action: 'start', snapshot, tutorial: {enabled: true, seen: [], language: en ? 'en' : 'es'}});
  reading(start, 'basic.introduction');
  const first = await request({action: 'tutorialPresent', narrating: null});
  const p = reading(first, 'basic.introduction');
  let second = await request({
    action: 'tutorialDismiss',
    messageId: p.id,
    variant: p.variant ?? null,
    automatic: false,
    narrating: null
  });
  if (second.tutorial.value !== true) throw Error('Tutorial dismissal was not accepted');
  // update can be required by the scheduling contract; do not fabricate a reading.
  if (!second.tutorial.presentation) second = await request({action: 'tutorialUpdate', narrating: null});
  reading(second, 'basic.center');
  return {first, second};
}
