/* ==========================================================
   Planning — moteur partagé (page publique + admin)
   Données : agenda.js → window.AGENDA = { settings, events, savedAt }
   Un événement :
   { id, title, date:"AAAA-MM-JJ", start:"08:30", end:"10:30",
     endDate:"AAAA-MM-JJ" (si ça déborde sur plusieurs jours), allDay:false,
     place:"", note:"", color:"#1E50D8", private:false,
     repeat:{ until:"AAAA-MM-JJ" } (chaque semaine) ou null }
   ========================================================== */
(function () {
  const P = (window.Planning = {});
  const pad = n => String(n).padStart(2, '0');
  const DOW = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  const DOW_LONG = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
  const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const MONTHS_S = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

  /* ── Dates & heures ── */
  P.pad = pad;
  P.ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  P.parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  P.addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  P.day0 = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  P.startOfWeek = d => { const x = P.day0(d); return P.addDays(x, -((x.getDay() + 6) % 7)); };
  P.toMin = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
  P.fromMin = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  P.fmt = t => { const [h, m] = String(t).split(':'); return `${pad(+h)} h ${pad(+m || 0)}`; };   // "08 h 30"
  P.fmtDate = (d, withYear) => `${DOW_LONG[(d.getDay() + 6) % 7]} ${d.getDate()} ${MONTHS[d.getMonth()]}${withYear ? ' ' + d.getFullYear() : ''}`;
  P.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  P.uid = () => Math.random().toString(36).slice(2, 10);

  /* Texte noir ou blanc selon la couleur du bloc */
  P.textOn = hex => {
    const h = String(hex || '').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(h)) return '#FFFFFF';
    const [r, g, b] = [0, 2, 4].map(i => { const v = parseInt(h.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? '#14101C' : '#FFFFFF';
  };

  /* Couleurs proposées (reprises du planning de référence) */
  P.PRESETS = [
    ['#1F7A3A', 'Sport'], ['#B3121B', 'Revue / urgent'], ['#6A1FC2', 'Admin / interview'], ['#F2C200', 'Réunion'],
    ['#1E50D8', 'Production / montage'], ['#1A9AA8', 'Projet'], ['#EC3F8C', 'Repas / perso'], ['#F06A0A', 'Conception'],
    ['#5B5670', 'Cours'], ['#B8A6E6', 'Accent']
  ];

  /* ── Occurrences (répétition hebdo + événements sur plusieurs jours) ── */
  function bounds(ev, dateStr) {
    const d = P.parse(dateStr);
    if (ev.allDay) {
      const endD = ev.endDate && ev.endDate >= ev.date ? P.addDays(d, (P.parse(ev.endDate) - P.parse(ev.date)) / 864e5) : d;
      return [d, P.addDays(endD, 1)];
    }
    const s = new Date(d.getTime()); s.setMinutes(P.toMin(ev.start || '09:00'));
    let e;
    if (ev.endDate && ev.endDate > ev.date) {
      e = P.addDays(d, Math.round((P.parse(ev.endDate) - P.parse(ev.date)) / 864e5)); e.setMinutes(P.toMin(ev.end || '10:00'));
    } else { e = new Date(d.getTime()); e.setMinutes(P.toMin(ev.end || '10:00')); if (e <= s) e = P.addDays(e, 1); }
    return [s, e];
  }
  P.bounds = bounds;

  /* toutes les occurrences qui touchent [from, to[ */
  P.occurrences = (events, from, to) => {
    const out = [];
    for (const ev of events || []) {
      if (!ev || !ev.date) continue;
      const dates = [ev.date];
      if (ev.repeat && ev.repeat.until) {
        let d = P.addDays(P.parse(ev.date), 7); const until = P.parse(ev.repeat.until);
        const skip = new Set(ev.repeat.skip || []);
        while (d <= until && d < to) { const s = P.ymd(d); if (!skip.has(s)) dates.push(s); d = P.addDays(d, 7); }
      }
      for (const ds of dates) {
        const [s, e] = bounds(ev, ds);
        if (e > from && s < to) out.push({ ev, date: ds, start: s, end: e });
      }
    }
    return out.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  };

  /* ── Version publique : les événements privés deviennent « Occupé » ── */
  P.publicData = data => ({
    settings: data.settings,
    savedAt: data.savedAt,
    pomodoro: data.pomodoro,
    events: data.events.map(ev => ev.private
      ? { id: ev.id, date: ev.date, endDate: ev.endDate, start: ev.start, end: ev.end, allDay: !!ev.allDay, repeat: ev.repeat || null, private: true, stars: ev.stars }
      : ev)
  });

  P.label = ev => ev.title || (ev.private ? 'Occupé' : 'Sans titre');

  /* ── Importance : 1 à 3 étoiles (plus il y en a, moins il faut me déranger) ── */
  P.STARS = { 1: 'Dispo', 2: 'Seulement si urgent', 3: 'Ne pas déranger' };
  P.STARS_HINT = { 1: 'tu peux m\'écrire', 2: 'seulement si urgent', 3: '' };
  P.starsHtml = n => n ? `<span class="stars" aria-label="Importance ${n} sur 3" title="${P.STARS[n]}">${'★'.repeat(n)}<i>${'★'.repeat(3 - n)}</i></span>` : '';

  /* ── Pomodoro (l'état est publié dans agenda.js, la phase est recalculée en direct) ── */
  P.POMO = { work: 25, short: 5, long: 15, every: 4, rounds: 4, label: '', stars: 3 };
  P.POMO_LABEL = { work: 'Focus', short: 'Pause', long: 'Grande pause' };
  P.pomo = (pm, now = Date.now()) => {
    if (!pm || !pm.startedAt) return null;
    const c = { ...P.POMO, ...pm }, t = (pm.pausedAt || now) - pm.startedAt;
    let acc = 0;
    for (let i = 1; i <= c.rounds; i++) {
      const w = c.work * 6e4;
      if (t < acc + w) return { phase: 'work', round: i, rounds: c.rounds, left: acc + w - t, total: w, label: c.label, stars: c.stars, paused: !!pm.pausedAt };
      acc += w;
      if (i === c.rounds) break;
      const long = i % c.every === 0, b = (long ? c.long : c.short) * 6e4;
      if (t < acc + b) return { phase: long ? 'long' : 'short', round: i, rounds: c.rounds, left: acc + b - t, total: b, label: c.label, stars: 0, paused: !!pm.pausedAt };
      acc += b;
    }
    return null;   // série terminée
  };
  P.mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
  P.renderPomo = (el, pm) => {
    const st = P.pomo(pm);
    el.classList.toggle('hidden', !st);
    if (!st) { el.innerHTML = ''; return null; }
    el.classList.toggle('is-break', st.phase !== 'work');
    el.classList.toggle('is-paused', st.paused);
    const off = (97.4 * st.left / st.total).toFixed(1);
    el.innerHTML = `<svg class="pomo__ring" viewBox="0 0 36 36" aria-hidden="true"><circle class="pomo__track" cx="18" cy="18" r="15.5"/><circle class="pomo__bar" cx="18" cy="18" r="15.5" style="stroke-dashoffset:${off}"/></svg>
      <span class="pomo__txt"><b>${st.paused ? 'En pause' : P.POMO_LABEL[st.phase]}</b> <span class="pomo__time">${P.mmss(st.left)}</span></span>
      <span class="pomo__meta">${st.round}/${st.rounds}${st.label ? ' · ' + P.esc(st.label) : ''}</span>`;
    return st;
  };

  /* ── Disponibilité maintenant ── */
  P.status = (events, now = new Date(), pm = null) => {
    const po = P.pomo(pm, +now);
    if (po && !po.paused) {
      if (po.phase === 'work') {
        const lvl = po.stars || 0;
        const extra = lvl && lvl < 3 ? ` · ${'★'.repeat(lvl)} ${P.STARS_HINT[lvl]}` : '';
        return { busy: lvl !== 1, level: lvl, title: lvl === 3 ? 'Ne pas déranger' : lvl === 1 ? 'Dispo' : 'Occupé', sub: `pomodoro ${po.round}/${po.rounds}${po.label ? ' · ' + po.label : ''} · encore ${P.mmss(po.left)}${extra}` };
      }
      return { busy: false, title: 'En pause', sub: `pomodoro · tu peux m'écrire · reprise dans ${P.mmss(po.left)}` };
    }
    const today = P.day0(now);
    const occ = P.occurrences(events, P.addDays(today, -2), P.addDays(today, 3));
    const cur = occ.filter(o => !o.ev.allDay && o.start <= now && o.end > now);
    if (cur.length) {
      // fin du bloc occupé : on enchaîne les événements qui se suivent
      const lvl = Math.max(0, ...cur.map(o => o.ev.stars || 0));
      let end = new Date(Math.max(...cur.map(o => o.end)));
      if (lvl !== 1) for (const o of occ) if (!o.ev.allDay && o.start <= end && o.end > end && o.ev.stars !== 1) end = o.end;
      const sameDay = P.ymd(end) === P.ymd(now);
      const until = sameDay ? P.fmt(P.fromMin(end.getHours() * 60 + end.getMinutes())) : P.fmtDate(end) + ' ' + P.fmt(P.fromMin(end.getHours() * 60 + end.getMinutes()));
      const what = cur[0].ev.private ? '' : ' · ' + P.label(cur[0].ev);
      const dnd = lvl === 3 ? ' · ★★★' : lvl ? ` · ${'★'.repeat(lvl)} ${P.STARS_HINT[lvl]}` : '';
      return { busy: lvl !== 1, level: lvl, title: lvl === 3 ? 'Ne pas déranger' : lvl === 1 ? 'Dispo' : 'Occupé', sub: `jusqu'à ${until}${what}${dnd}` };
    }
    const next = occ.find(o => !o.ev.allDay && o.start > now && P.ymd(o.start) === P.ymd(now));
    if (next) return { busy: false, title: 'Dispo', sub: `jusqu'à ${P.fmt(P.fromMin(next.start.getHours() * 60 + next.start.getMinutes()))}` };
    return { busy: false, title: 'Dispo', sub: 'rien de prévu pour le reste de la journée' };
  };

  /* ── Intitulé de la période affichée ── */
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  P.rangeLabel = (view, anchor) => cap(rangeLabel(view, anchor));
  function rangeLabel(view, anchor) {
    if (view === 'month') return `${MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`;
    if (view === 'day') return P.fmtDate(anchor, anchor.getFullYear() !== new Date().getFullYear());
    const a = P.startOfWeek(anchor), b = P.addDays(a, 6);
    if (a.getMonth() === b.getMonth()) return `${a.getDate()} – ${b.getDate()} ${MONTHS_S[b.getMonth()]} ${b.getFullYear()}`;
    return `${a.getDate()} ${MONTHS_S[a.getMonth()]} – ${b.getDate()} ${MONTHS_S[b.getMonth()]} ${b.getFullYear()}`;
  }
  P.step = (view, anchor, dir) => view === 'month'
    ? new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1)
    : P.addDays(anchor, dir * (view === 'day' ? 1 : 7));

  /* ── Rendu ── */
  function evStyle(ev) {
    if (ev.private && !ev.title) return '';
    const c = ev.color || '#5B5670';
    return `--ev:${c};--ev-text:${P.textOn(c)}`;
  }
  function evClasses(ev, admin) {
    let c = '';
    if (ev.private && (!admin || !ev.title)) c += ' is-private';
    if (ev.private && admin && ev.title) c += ' is-secret';
    return c;
  }

  /* place les blocs qui se chevauchent côte à côte */
  function layout(segs) {
    segs.sort((a, b) => a.s - b.s || (b.e - b.s) - (a.e - a.s));
    let cluster = [], ends = [], clusterEnd = -1;
    const flush = () => { cluster.forEach(x => (x.n = ends.length)); cluster = []; ends = []; };
    for (const sg of segs) {
      if (sg.s >= clusterEnd) { flush(); clusterEnd = -1; }
      let col = ends.findIndex(e => e <= sg.s);
      if (col < 0) { col = ends.length; ends.push(sg.e); } else ends[col] = sg.e;
      sg.col = col; cluster.push(sg); clusterEnd = Math.max(clusterEnd, sg.e);
    }
    flush();
    return segs;
  }

  P.render = (root, { data, view, anchor, admin = false, now = new Date() }) => {
    const events = data.events || [];
    const scrollEl = root.querySelector('.cal__scroll');
    const prevScroll = scrollEl ? scrollEl.scrollTop : null;
    root.classList.toggle('is-admin', admin);
    if (view === 'month') return renderMonth(root, events, anchor, now, admin);

    const nDays = view === 'day' ? 1 : 7;
    const first = view === 'day' ? P.day0(anchor) : P.startOfWeek(anchor);
    const days = Array.from({ length: nDays }, (_, i) => P.addDays(first, i));
    const last = P.addDays(first, nDays);
    const occ = P.occurrences(events, first, last);
    const todayStr = P.ymd(now);

    // en-têtes
    let head = '<div></div>' + days.map(d => {
      const s = P.ymd(d), wd = (d.getDay() + 6) % 7, tag = view === 'week' ? 'button' : 'div';
      return `<${tag} class="dayhead${s === todayStr ? ' is-today' : ''}" data-goto="${s}"${tag === 'button' ? ` aria-label="Voir le ${P.fmtDate(d)}"` : ''}>
        <span class="dayhead__dow">${DOW[wd]}</span><span class="dayhead__num">${d.getDate()}</span></${tag}>`;
    }).join('');

    // bandeau « journée entière »
    const allday = occ.filter(o => o.ev.allDay);
    let alldayHtml = '';
    if (allday.length) {
      alldayHtml = '<div class="allday__label">Journée</div>' + days.map(d => {
        const s = P.ymd(d), dEnd = P.addDays(d, 1);
        const items = allday.filter(o => o.start < dEnd && o.end > d);
        return `<div class="allday__cell">${items.map(o => `<button class="chip${evClasses(o.ev, admin)}" style="${evStyle(o.ev)}" data-id="${o.ev.id}" data-occ="${o.date}">${P.esc(P.label(o.ev))}${P.starsHtml(o.ev.stars)}</button>`).join('')}</div>`;
      }).join('');
    }

    // corps : heures + colonnes
    let hours = '<div class="hours">';
    for (let h = 1; h < 24; h++) hours += `<span style="top:calc(var(--hh) * ${h})">${pad(h)} h 00</span>`;
    hours += '</div>';

    const cols = days.map(d => {
      const s = P.ymd(d), d1 = P.addDays(d, 1);
      const segs = occ.filter(o => !o.ev.allDay && o.start < d1 && o.end > d).map(o => ({
        o,
        s: Math.max(0, (o.start - d) / 6e4),
        e: Math.min(1440, (o.end - d) / 6e4)
      }));
      layout(segs);
      const blocks = segs.map(sg => {
        const { o } = sg, ev = o.ev, dur = sg.e - sg.s;
        const top = sg.s / 60, h = Math.max(dur, 15) / 60;
        const w = 100 / sg.n, left = sg.col * w;
        const width = sg.col === sg.n - 1 ? w : w * 1.0;
        const short = dur < 50, tiny = dur < 25;
        const st = P.fmt(P.fromMin(o.start.getHours() * 60 + o.start.getMinutes()));
        const en = P.fmt(P.fromMin(o.end.getHours() * 60 + o.end.getMinutes()));
        const past = o.end < now ? ' is-past' : '';
        const showPlace = ev.place && !(ev.private && !admin);
        const drag = admin && P.ymd(o.start) === P.ymd(new Date(o.end - 1)) ? ' data-drag="1"' : '';
        return `<div class="ev${evClasses(ev, admin)}${short ? ' is-short' : ''}${tiny ? ' is-tiny' : ''}${past}" role="button" tabindex="0"
          style="${evStyle(ev)};top:calc(var(--hh) * ${top});height:calc(var(--hh) * ${h} - 2px);left:calc(${left}% + 2px);width:calc(${width}% - 4px)"
          data-id="${ev.id}" data-occ="${o.date}"${drag} aria-label="${P.esc(P.label(ev))}, ${st} – ${en}">
          ${P.starsHtml(ev.stars)}<span class="ev__title">${P.esc(P.label(ev))}</span>
          <span class="ev__time">${st} – ${en}</span>
          ${showPlace ? `<span class="ev__place">${P.esc(ev.place)}</span>` : ''}
          ${drag ? '<span class="ev__resize" data-resize="1"></span>' : ''}
        </div>`;
      }).join('');
      const nowLine = s === todayStr ? `<div class="now" style="top:calc(var(--hh) * ${(now.getHours() * 60 + now.getMinutes()) / 60})"></div>` : '';
      return `<div class="col${s === todayStr ? ' is-today' : ''}" data-date="${s}">${blocks}${nowLine}</div>`;
    }).join('');

    root.innerHTML = `
      <div class="cal__head" style="--days:${nDays}">${head}</div>
      <div class="cal__allday" style="--days:${nDays}">${alldayHtml}</div>
      <div class="cal__scroll"><div class="cal__body" style="--days:${nDays}">${hours}${cols}</div></div>`;

    const sc = root.querySelector('.cal__scroll');
    const hh = sc.querySelector('.cal__body').offsetHeight / 24;
    // nouvelle période affichée : on recadre sur ce qui compte ; sinon (rechargement, modif) on garde la position
    const key = view + P.ymd(first);
    if (prevScroll === null || root.dataset.key !== key) {
      let target = (data.settings?.scrollTo ?? 7) * 60;
      const timed = occ.filter(o => !o.ev.allDay);
      if (days.some(d => P.ymd(d) === todayStr)) target = Math.max(0, now.getHours() * 60 + now.getMinutes() - 60);
      else if (timed.length) target = Math.min(target, ...timed.map(o => o.start < first ? 0 : o.start.getHours() * 60 + o.start.getMinutes()));
      sc.scrollTop = Math.max(0, hh * target / 60 - 10);
    } else sc.scrollTop = prevScroll;
    root.dataset.key = key;
    root.style.setProperty('--sbw', (sc.offsetWidth - sc.clientWidth) + 'px');
  };

  function renderMonth(root, events, anchor, now, admin) {
    const m0 = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const first = P.startOfWeek(m0), last = P.addDays(first, 42);
    const occ = P.occurrences(events, first, last);
    const todayStr = P.ymd(now);
    let html = DOW.map(d => `<div class="month__dow">${d}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = P.addDays(first, i), s = P.ymd(d), d1 = P.addDays(d, 1);
      const items = occ.filter(o => o.start < d1 && o.end > d).sort((a, b) => (b.ev.allDay - a.ev.allDay) || a.start - b.start);
      const show = items.slice(0, 3);
      html += `<div class="mcell${d.getMonth() !== m0.getMonth() ? ' is-out' : ''}${s === todayStr ? ' is-today' : ''}" data-goto="${s}">
        <span class="mcell__num">${d.getDate()}</span>
        ${show.map(o => o.ev.allDay
          ? `<button class="chip${evClasses(o.ev, admin)}" style="${evStyle(o.ev)}" data-id="${o.ev.id}" data-occ="${o.date}">${P.esc(P.label(o.ev))}${P.starsHtml(o.ev.stars)}</button>`
          : `<button class="chip chip--timed${evClasses(o.ev, admin)}" style="${evStyle(o.ev)}" data-id="${o.ev.id}" data-occ="${o.date}"><i></i>${P.fmt(P.fromMin(o.start.getHours() * 60 + o.start.getMinutes()))} ${P.esc(P.label(o.ev))}${P.starsHtml(o.ev.stars)}</button>`).join('')}
        ${items.length > 3 ? `<span class="mcell__more">+ ${items.length - 3} autre${items.length - 3 > 1 ? 's' : ''}</span>` : ''}
      </div>`;
    }
    root.innerHTML = `<div class="month">${html}</div>`;
  }

  /* déplace la ligne « maintenant » sans tout redessiner */
  P.tickNow = root => {
    const now = new Date(), s = P.ymd(now);
    root.querySelectorAll('.now').forEach(n => n.remove());
    const col = root.querySelector(`.col[data-date="${s}"]`);
    if (col) col.insertAdjacentHTML('beforeend', `<div class="now" style="top:calc(var(--hh) * ${(now.getHours() * 60 + now.getMinutes()) / 60})"></div>`);
  };

  /* ── Fiche détail (page publique et admin en lecture) ── */
  P.detailHtml = (ev, occDate) => {
    const [s, e] = bounds(ev, occDate);
    const sameDay = P.ymd(s) === P.ymd(new Date(e - 1));
    let when;
    if (ev.allDay) when = sameDay ? P.fmtDate(s, true) : `du ${P.fmtDate(s)} au ${P.fmtDate(new Date(e - 1), true)}`;
    else if (sameDay) when = `${P.fmtDate(s, true)}<br><b>${P.fmt(ev.start)} – ${P.fmt(ev.end)}</b>`;
    else when = `du ${P.fmtDate(s)} <b>${P.fmt(ev.start)}</b><br>au ${P.fmtDate(e)} <b>${P.fmt(ev.end)}</b>`;
    const pub = ev.private && !ev.title;
    return `<div class="detail__bar" style="${pub ? '--ev:var(--muted)' : evStyle(ev)}"></div>
      <h2 class="detail__title">${P.esc(P.label(ev))}</h2>
      <div class="detail__row"><span class="ico">◷</span><span>${when}${ev.repeat ? '<br>Chaque semaine' : ''}</span></div>
      ${ev.stars ? `<div class="detail__row"><span class="ico">★</span><span><b>${'★'.repeat(ev.stars)}${'☆'.repeat(3 - ev.stars)}</b> ${P.STARS[ev.stars]}</span></div>` : ''}
      ${ev.place && !pub ? `<div class="detail__row"><span class="ico">⌖</span><span><b>${P.esc(ev.place)}</b></span></div>` : ''}
      ${ev.note && !pub ? `<p class="detail__note">${P.esc(ev.note)}</p>` : ''}
      ${pub ? '<p class="detail__note" style="color:var(--muted)">Créneau occupé, détails privés.</p>' : ''}`;
  };

  /* ── Couleurs de la DA + polices ── */
  P.applyTheme = settings => {
    const c = settings?.colors || {};
    const r = document.documentElement.style;
    if (c.c60) r.setProperty('--c60', c.c60);
    if (c.c30) r.setProperty('--c30', c.c30);
    if (c.c10) { r.setProperty('--c10', c.c10); r.setProperty('--on-accent', P.textOn(c.c10)); }
    if (c.c60) r.setProperty('--text', P.textOn(c.c60) === '#FFFFFF' ? '#F2EFF8' : '#14101C');
    if (!document.getElementById('fonts')) {
      const l = document.createElement('link'); l.id = 'fonts'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,800&family=Hanken+Grotesk:wght@400;500;600;700&display=swap';
      document.head.appendChild(l);
    }
  };

  P.toast = (msg, ms = 2600) => {
    let t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('is-on');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('is-on'), ms);
  };
})();
