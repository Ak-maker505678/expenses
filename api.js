// Expenses: data layer. Talks to your Supabase project using the settings in config.js.
(function () {
  const toClaim = r => ({
    id: r.id, ref: r.ref, by: r.by_email, ev: r.event_id || '', desc: r.descr, amt: +r.amount, date: r.bill_date,
    cat: r.category, mode: r.mode, inv: r.inv, note: r.note, nobill: !!r.nobill,
    files: (r.files || []).map(f => ({ id: f.path, t: f.type, n: f.name })),
    st: r.status, back: r.back || '', backAt: r.back_at || '', paidRef: r.paid_ref || '', paidOn: r.paid_on || '',
    hist: r.hist || [], at: Date.parse(r.created_at), up: Date.parse(r.updated_at),
    loc: r.location || '', cc: r.cost_centre || '', from: r.date_from || '', to: r.date_to || '', km: r.km == null ? null : +r.km,
    rf: r.route_from || '', rt: r.route_to || '', meal: r.meal || '', att: r.attendees || '', pre: r.preapproval || '',
    exc: !!r.exception, excR: r.exception_reason || '', cap: r.cap_amount == null ? null : +r.cap_amount, late: r.late_reason || '',
    dept: r.dept || '', grade: r.grade || '', needsM: !!r.needs_mgmt, revKind: r.rev_kind || '',
    revBy: r.reviewed_by || '', chkBy: r.checked_by || '', mgmtBy: r.mgmt_by || ''
  });
  const toEvent = r => ({
    id: r.id, name: r.name, client: r.client || '', code: r.code || '', date: r.event_date || '',
    budget: +r.budget || 0, open: r.open !== false, at: Date.parse(r.created_at)
  });
  const toMember = x => ({
    email: x.email, name: x.name || '', role: x.role, dept: x.dept || '', grade: x.grade || '', empId: x.emp_id || '',
    approver: !!x.approver, ack: x.policy_ack_at || null
  });
  const fail = m => { throw new Error(m); };

  function jwtRole(k) {
    try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role || ''; } catch (e) { return ''; }
  }

  function supabaseApi(cfg) {
    const url = String(cfg.supabaseUrl || '').trim().replace(/\/+$/, '');
    const key = String(cfg.supabaseKey || '').trim();
    if (/^sb_secret_/i.test(key) || jwtRole(key) === 'service_role')
      return { error: 'The key in config.js is a SECRET key. Remove it now and use the publishable (anon) key instead. Never put the secret key on a website.' };
    if (!url) return { error: 'Add your Supabase project address to config.js. See the setup guide.' };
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
        const [m, d, s, e, c] = await Promise.all([all('members'), all('departments'), all('app_settings'), all('events'), all('claims')]);
        const pol = s.find(x => x.key === 'policy');
        return {
          members: m.map(toMember),
          depts: d.map(x => ({ name: x.name, head: x.head_email || '', alt: x.alt_email || '', sort: x.sort || 0 })).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name)),
          policy: pol ? pol.value : null,
          events: e.map(toEvent), claims: c.map(toClaim)
        };
      },
      subscribe(cb) {
        const ch = sb.channel('expenses-db');
        for (const t of ['claims', 'events', 'members', 'departments']) ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => cb());
        ch.subscribe();
        return () => sb.removeChannel(ch);
      },
      submitClaim: p => rpc('submit_claim', { p }),
      editClaim: (id, p) => rpc('edit_claim', { p_id: id, p }),
      withdraw: id => rpc('withdraw_claim', { p_id: id }),
      approve: id => rpc('approve_claim', { p_id: id }),
      sendBack: (id, reason) => rpc('send_back', { p_id: id, reason }),
      decline: (id, reason) => rpc('decline_claim', { p_id: id, reason }),
      markPaid: (ids, ref, on) => rpc('mark_paid', { p_ids: ids, p_ref: ref, p_on: on || null }),
      setMyName: n => rpc('set_my_name', { n }),
      ackPolicy: () => rpc('ack_policy', {}),
      async saveEvent(id, d) {
        if (id) changed(unwrap(await sb.from('events').update(d).eq('id', id).select('id')), 'change events');
        else { const s = await this.session(); unwrap(await sb.from('events').insert({ ...d, created_by: s ? s.email : '' })); }
      },
      async addEvents(rows) { const s = await this.session(); unwrap(await sb.from('events').insert(rows.map(r => ({ ...r, created_by: s ? s.email : '' })))); },
      async setEventOpen(id, open) { changed(unwrap(await sb.from('events').update({ open }).eq('id', id).select('id')), 'change events'); },
      async addMember(m) { unwrap(await sb.from('members').insert(m)); },
      async updateMember(email, patch) { changed(unwrap(await sb.from('members').update(patch).eq('email', email).select('email')), 'make that change'); },
      async removeMember(email) { changed(unwrap(await sb.from('members').delete().eq('email', email).select('email')), 'remove them'); },
      async updateDept(name, patch) { changed(unwrap(await sb.from('departments').update(patch).eq('name', name).select('name')), 'change departments'); },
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

  window.makeExpensesApi = cfg => supabaseApi(cfg || {});
})();
