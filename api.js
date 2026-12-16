// Event expenses: data layer.
// Live mode talks to your Supabase project. With no Supabase settings in
// config.js, the site runs in preview mode and keeps data in this browser.
(function () {
  const toClaim = r => ({
    id: r.id, ref: r.ref, by: r.by_email, ev: r.event_id, desc: r.descr, amt: +r.amount, date: r.bill_date,
    cat: r.category, mode: r.mode, inv: r.inv, note: r.note, nobill: !!r.nobill,
    files: (r.files || []).map(f => ({ id: f.path, t: f.type, n: f.name })),
    st: r.status, back: r.back || '', backAt: r.back_at || '', paidRef: r.paid_ref || '', paidOn: r.paid_on || '',
    hist: r.hist || [], at: Date.parse(r.created_at), up: Date.parse(r.updated_at)
  });
  const toEvent = r => ({
    id: r.id, name: r.name, client: r.client || '', code: r.code || '', date: r.event_date || '',
    budget: +r.budget || 0, head: r.head_email || null, open: r.open !== false, at: Date.parse(r.created_at)
  });
  const fail = m => { throw new Error(m); };

  function jwtRole(k) {
    try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role || ''; } catch (e) { return ''; }
  }

  // ------------------------------------------------------------------ live
  function supabaseApi(cfg) {
    const url = String(cfg.supabaseUrl || '').trim().replace(/\/+$/, '');
    const key = String(cfg.supabaseKey || '').trim();
    if (/^sb_secret_/i.test(key) || jwtRole(key) === 'service_role')
      return { error: 'The key in config.js is a SECRET key. Remove it now and use the publishable (anon) key instead. Never put the secret key on a website.' };
    if (!key) return { error: 'One step left: paste your Supabase publishable key into config.js (Supabase > Project Settings > API Keys). See step 2.4 of the setup guide.' };
    if (!/^https:\/\//.test(url)) return { error: 'The Supabase address in config.js should start with https://' };
    if (!window.supabase || !window.supabase.createClient) return { error: 'The Supabase library didn’t load. Make sure the vendor folder was uploaded with the other files.' };
    let sb; try { sb = window.supabase.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }); } catch (e) { return { error: 'The Supabase settings in config.js look wrong: ' + (e.message || e) }; }
    const unwrap = ({ data, error }) => { if (error) throw error; return data; };
    const here = () => location.origin + location.pathname;
    const who = u => u ? { email: String(u.email || '').toLowerCase(), uid: u.id } : null;
    const rpc = async (fn, args) => unwrap(await sb.rpc(fn, args));
    const all = async t => { let out = [], from = 0; for (;;) { const d = unwrap(await sb.from(t).select('*').range(from, from + 999)); out = out.concat(d); if (d.length < 1000) return out; from += 1000; } };
    const changed = (rows, what) => { if (!rows || !rows.length) fail('You don’t have permission to ' + what + '.'); };
    return {
      mode: 'live',
      async session() { const { data } = await sb.auth.getSession(); return who(data.session && data.session.user); },
      onAuth(cb) { sb.auth.onAuthStateChange((ev, s) => { if (ev !== 'TOKEN_REFRESHED') cb(who(s && s.user)); }); },
      async signInGoogle() {
        // Check first, so people get a clear message instead of Supabase's error page.
        try {
          const r = await fetch(url + '/auth/v1/settings', { headers: { apikey: key } });
          if (r.ok) { const j = await r.json(); if (j && j.external && j.external.google === false) fail('Unsupported provider: provider is not enabled'); }
        } catch (e) { if (/provider is not enabled/.test(e.message || '')) throw e; }
        unwrap(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: here() } }));
      },
      async signInEmail(email) { unwrap(await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: here(), shouldCreateUser: true } })); },
      async signOut() { await sb.auth.signOut(); },
      async load() {
        const [m, e, c] = await Promise.all([all('members'), all('events'), all('claims')]);
        return { members: m.map(x => ({ email: x.email, name: x.name || '', role: x.role })), events: e.map(toEvent), claims: c.map(toClaim) };
      },
      subscribe(cb) {
        const ch = sb.channel('expenses-db');
        for (const t of ['claims', 'events', 'members']) ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => cb());
        ch.subscribe();
        return () => sb.removeChannel(ch);
      },
      submitClaim: p => rpc('submit_claim', { p }),
      editClaim: (id, p) => rpc('edit_claim', { p_id: id, p }),
      withdraw: id => rpc('withdraw_claim', { p_id: id }),
      approve: id => rpc('approve_claim', { p_id: id }),
      sendBack: (id, reason) => rpc('send_back', { p_id: id, reason }),
      markPaid: (ids, ref, on) => rpc('mark_paid', { p_ids: ids, p_ref: ref, p_on: on || null }),
      setMyName: n => rpc('set_my_name', { n }),
      async saveEvent(id, d) {
        if (id) changed(unwrap(await sb.from('events').update(d).eq('id', id).select('id')), 'change events');
        else { const s = await this.session(); unwrap(await sb.from('events').insert({ ...d, created_by: s ? s.email : '' })); }
      },
      async addEvents(rows) { const s = await this.session(); unwrap(await sb.from('events').insert(rows.map(r => ({ ...r, created_by: s ? s.email : '' })))); },
      async setEventOpen(id, open) { changed(unwrap(await sb.from('events').update({ open }).eq('id', id).select('id')), 'change events'); },
      async addMember(m) { unwrap(await sb.from('members').insert(m)); },
      async updateMember(email, patch) { changed(unwrap(await sb.from('members').update(patch).eq('email', email).select('email')), 'make that change'); },
      async removeMember(email) { changed(unwrap(await sb.from('members').delete().eq('email', email).select('email')), 'remove them'); },
      async upload(blob, type, name) {
        const s = await this.session(); if (!s) fail('Sign in again to upload.');
        const ext = type === 'application/pdf' ? 'pdf' : type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : type === 'image/gif' ? 'gif' : 'jpg';
        const path = `${s.uid}/${crypto.randomUUID()}.${ext}`;
        unwrap(await sb.storage.from('bills').upload(path, blob, { contentType: type, upsert: false }));
        return { id: path, t: type, n: name };
      },
      async removeFile(path) { await sb.storage.from('bills').remove([path]); },
      async fileUrls(paths) {
        const d = unwrap(await sb.storage.from('bills').createSignedUrls(paths, 3600)); const o = {};
        for (const x of d || []) if (x && !x.error && (x.signedUrl || x.signedURL)) o[x.path] = x.signedUrl || x.signedURL;
        return o;
      }
    };
  }

  // --------------------------------------------------------------- preview
  function demoApi() {
    const KEY = 'event-expenses-preview', ME = 'you@example.com', UID = '00000000-0000-4000-8000-000000000001';
    const blank = () => ({ members: [{ email: ME, name: '', role: 'owner', added_at: new Date().toISOString() }], events: [], claims: [], files: {} });
    let db; try { db = JSON.parse(localStorage.getItem(KEY)) || blank(); } catch (e) { db = blank(); }
    const subs = new Set();
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { fail('This browser’s storage is full. Use “Clear preview data” and try again.'); } subs.forEach(f => setTimeout(f, 0)); };
    const now = () => new Date().toISOString(), ms = () => Date.now();
    const h = (a, n, by) => ({ a, by: by || ME, at: ms(), n: n || '' });
    const role = e => (db.members.find(m => m.email === e) || {}).role;
    const isFin = () => ['owner', 'finance'].includes(role(ME));
    const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
    const claim = id => db.claims.find(c => c.id === id) || fail('Claim not found.');
    const event = id => db.events.find(e => e.id === id);
    const first = ev => ev.head_email && ev.head_email !== ME ? 'pending_head' : 'pending_finance';
    const note = ev => ev.head_email ? 'You head this event, so it went straight to Finance.' : 'This event has no event head, so it went straight to Finance.';
    function check(p, allowClosed) {
      const ev = event(p.event_id); if (!ev) fail('Choose the event this bill belongs to.');
      if (!ev.open && ev.id !== allowClosed) fail('That event is closed. Choose another one.');
      if (!String(p.descr || '').trim()) fail('Say what the expense was for.');
      if (!(+p.amount > 0)) fail('Enter the amount in rupees.');
      if (!p.bill_date) fail('Add the bill date.');
      if (!(p.files || []).length && !p.nobill) fail('Attach at least one bill, or tick “I don’t have a bill”.');
      if (!(p.files || []).length && !String(p.note || '').trim()) fail('Add a note explaining why there’s no bill.');
      return ev;
    }
    const fields = p => ({ event_id: p.event_id, descr: String(p.descr).trim().slice(0, 200), amount: Math.round(+p.amount * 100) / 100, bill_date: p.bill_date, category: p.category || 'Other', mode: p.mode || '', inv: (p.inv || '').trim(), note: (p.note || '').trim(), files: p.files || [], nobill: !(p.files || []).length });
    const ref = () => { const d = new Date(); return 'EX-' + String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + '-' + Math.random().toString(16).slice(2, 6).toUpperCase(); };

    function sample() {
      const team = [['priya@example.com', 'Priya Sharma', 'finance'], ['rahul@example.com', 'Rahul Mehta', 'member'], ['ananya@example.com', 'Ananya Iyer', 'member'], ['vikram@example.com', 'Vikram Rao', 'member']];
      for (const [email, name, r] of team) if (!db.members.some(m => m.email === email)) db.members.push({ email, name, role: r, added_at: now() });
      const mk = (name, client, code, date, budget, head) => { const e = { id: uuid(), name, client, code, event_date: date, budget, head_email: head, open: true, created_at: now(), created_by: ME }; db.events.push(e); return e.id; };
      const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
      const e1 = mk('Dealer meet, Pune', 'Acme Motors', 'DM-27', d(20), 150000, 'rahul@example.com');
      const e2 = mk('Annual offsite, Goa', 'Internal', 'OFF-01', d(60), 400000, 'ananya@example.com');
      const e3 = mk('Product launch, Delhi', 'Zen Foods', 'ZF-11', d(5), 250000, null);
      const t = n => ms() - n * 864e5;
      const add = (by, ev, descr, amount, date, cat, st, extra) => {
        const hist = [{ a: 'submitted', by, at: t(+date.slice(-2) % 9 + 3), n: '' }];
        if (['pending_finance', 'approved', 'paid'].includes(st)) hist.push({ a: 'head_ok', by: 'rahul@example.com', at: t(2), n: '' });
        if (['approved', 'paid'].includes(st)) hist.push({ a: 'fin_ok', by: 'priya@example.com', at: t(1.5), n: '' });
        if (st === 'paid') hist.push({ a: 'paid', by: 'priya@example.com', at: t(1), n: 'Ref UTR40921 · paid' });
        if (st === 'rejected') hist.push({ a: 'sent_back', by: 'rahul@example.com', at: t(1), n: 'Bill photo is blurry, please upload a clearer one' });
        db.claims.push({ id: uuid(), ref: ref(), by_email: by, event_id: ev, descr, amount, bill_date: date, category: cat, mode: 'UPI', inv: '', note: 'Sample claim', nobill: true, files: [], status: st, back: st === 'rejected' ? 'Bill photo is blurry, please upload a clearer one' : '', back_at: st === 'rejected' ? 'head' : '', paid_ref: st === 'paid' ? 'UTR40921' : '', paid_on: st === 'paid' ? d(1) : null, hist, created_at: new Date(hist[0].at).toISOString(), updated_at: now(), ...(extra || {}) });
      };
      add('vikram@example.com', e1, 'Cab to venue and back', 1240, d(18), 'Local conveyance', 'pending_head');
      add('ananya@example.com', e1, 'Banner printing', 8600, d(19), 'Printing & materials', 'pending_finance');
      add('vikram@example.com', e1, 'Snacks for volunteers', 2350, d(17), 'Food & refreshments', 'approved');
      add('rahul@example.com', e2, 'Hotel stay, 2 nights', 18400, d(58), 'Accommodation', 'paid');
      add('vikram@example.com', e2, 'Flight to Goa', 7800, d(61), 'Travel', 'paid');
      add('ananya@example.com', e2, 'Team dinner', 12600, d(57), 'Food & refreshments', 'approved');
      add('vikram@example.com', e3, 'Stage lighting advance', 15000, d(4), 'Venue & setup', 'pending_finance');
      add(ME, e3, 'Courier for samples', 950, d(3), 'Other', 'rejected');
      save();
    }

    return {
      mode: 'demo',
      async session() { return { email: ME, uid: UID }; },
      onAuth() {},
      async signInGoogle() {}, async signInEmail() {}, async signOut() {},
      async load() { return { members: db.members.map(m => ({ email: m.email, name: m.name, role: m.role })), events: db.events.map(toEvent), claims: db.claims.map(toClaim) }; },
      subscribe(cb) { subs.add(cb); return () => subs.delete(cb); },
      async submitClaim(p) {
        if (!role(ME)) fail('You are not on this tracker’s team yet.');
        const ev = check(p); const st = first(ev); const hist = [h('submitted')]; if (st === 'pending_finance') hist.push(h('auto', note(ev)));
        const c = { id: uuid(), ref: ref(), by_email: ME, ...fields(p), status: st, back: '', back_at: '', paid_ref: '', paid_on: null, hist, created_at: now(), updated_at: now() };
        db.claims.push(c); save(); return c.id;
      },
      async editClaim(id, p) {
        const c = claim(id); if (c.by_email !== ME) fail('You can only edit your own claims.');
        if (!['pending_head', 'rejected'].includes(c.status)) fail('This claim has already moved on and can’t be edited.');
        const ev = check(p, c.event_id); const resub = c.status === 'rejected', moved = ev.id !== c.event_id;
        const st = resub || moved ? first(ev) : c.status;
        c.hist.push(h(resub ? 'resubmitted' : 'edited')); if ((resub || moved) && st === 'pending_finance') c.hist.push(h('auto', note(ev)));
        Object.assign(c, fields(p), { status: st, updated_at: now() }); if (resub) { c.back = ''; c.back_at = ''; } save();
      },
      async withdraw(id) { const c = claim(id); if (c.by_email !== ME || !['pending_head', 'pending_finance', 'rejected'].includes(c.status)) fail('This claim can’t be withdrawn.'); c.status = 'withdrawn'; c.hist.push(h('withdrawn')); c.updated_at = now(); save(); },
      async approve(id) {
        const c = claim(id), ev = event(c.event_id) || {};
        if (c.status === 'pending_head' && ev.head_email === ME && c.by_email !== ME) { c.status = 'pending_finance'; c.hist.push(h('head_ok')); }
        else if (c.status === 'pending_finance' && isFin() && (c.by_email !== ME || role(ME) === 'owner')) { c.status = 'approved'; c.hist.push(h('fin_ok')); }
        else fail('This claim has already moved on, or it isn’t yours to approve.');
        c.updated_at = now(); save(); return c.status;
      },
      async sendBack(id, reason) {
        if (!String(reason || '').trim()) fail('Add a short reason so they know what to fix.');
        const c = claim(id), ev = event(c.event_id) || {}; let at;
        if (c.status === 'pending_head' && ev.head_email === ME && c.by_email !== ME) at = 'head';
        else if (c.status === 'pending_finance' && isFin() && (c.by_email !== ME || role(ME) === 'owner')) at = 'finance';
        else fail('This claim has already moved on, or it isn’t yours to send back.');
        Object.assign(c, { status: 'rejected', back: reason.trim(), back_at: at, updated_at: now() }); c.hist.push(h('sent_back', reason.trim())); save();
      },
      async markPaid(ids, r, on) {
        if (!isFin()) fail('Only Finance can record payments.'); if (!String(r || '').trim()) fail('Add the payment reference so the record can be traced.');
        let n = 0; for (const c of db.claims) if (ids.includes(c.id) && c.status === 'approved') { Object.assign(c, { status: 'paid', paid_ref: r.trim(), paid_on: on || null, updated_at: now() }); c.hist.push(h('paid', 'Ref ' + r.trim())); n++; }
        save(); return n;
      },
      async setMyName(n) { const m = db.members.find(x => x.email === ME); if (m) m.name = String(n || '').trim().slice(0, 60); save(); },
      async saveEvent(id, d) {
        if (!isFin()) fail('Only Finance can change events.');
        if (id) Object.assign(event(id) || fail('Event not found.'), d); else db.events.push({ id: uuid(), open: true, created_at: now(), created_by: ME, ...d });
        save();
      },
      async addEvents(rows) { if (!isFin()) fail('Only Finance can add events.'); for (const r of rows) db.events.push({ id: uuid(), open: true, created_at: now(), created_by: ME, ...r }); save(); },
      async setEventOpen(id, open) { if (!isFin()) fail('Only Finance can change events.'); (event(id) || fail('Event not found.')).open = open; save(); },
      async addMember(m) {
        if (role(ME) !== 'owner') fail('Only the owner can change the team.'); if (db.members.some(x => x.email === m.email)) fail('That email is already on the team.');
        db.members.push({ ...m, added_at: now() }); save();
      },
      async updateMember(email, patch) { if (role(ME) !== 'owner' || (email === ME && patch.role && patch.role !== 'owner')) fail('You don’t have permission to make that change.'); Object.assign(db.members.find(x => x.email === email) || fail('Not found.'), patch); save(); },
      async removeMember(email) {
        if (role(ME) !== 'owner' || email === ME) fail('You don’t have permission to remove them.');
        db.members = db.members.filter(x => x.email !== email); for (const e of db.events) if (e.head_email === email) e.head_email = null; save();
      },
      async upload(blob, type, name) {
        if (blob.size > 1.5e6) fail('In preview mode, files must be under 1.5 MB. Live mode takes files up to 32 MB.');
        const url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
        const path = UID + '/' + uuid(); db.files[path] = url; save(); return { id: path, t: type, n: name };
      },
      async removeFile(path) { delete db.files[path]; save(); },
      async fileUrls(paths) { const o = {}; for (const p of paths) if (db.files[p]) o[p] = db.files[p]; return o; },
      loadSample() { sample(); },
      clear() { db = blank(); save(); }
    };
  }

  window.makeExpensesApi = cfg => (cfg && (cfg.supabaseUrl || cfg.supabaseKey)) ? supabaseApi(cfg) : demoApi();
})();
