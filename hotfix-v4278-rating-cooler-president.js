(() => {
  "use strict";
  if (window.__SWE_4278) return;
  window.__SWE_4278 = true;
  const E = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>\"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '\"': "&quot;" })[c],
    );
  const appState = () => {
    try {
      return typeof S !== "undefined" ? S : null;
    } catch (_) {
      return null;
    }
  };
  const client = () => {
    try {
      return typeof sb !== "undefined" ? sb : null;
    } catch (_) {
      return null;
    }
  };
  const isAdminUser = () => {
    try {
      return typeof isAdmin === "function" && isAdmin();
    } catch (_) {
      return false;
    }
  };
  const money = (c) =>
    ((Number(c) || 0) / 100).toLocaleString("fr-FR", {
      style: "currency",
      currency: "EUR",
    });
  function style() {
    if (E("swe4278Style")) return;
    const s = document.createElement("style");
    s.id = "swe4278Style";
    s.textContent = `
.swe-president-badge{display:inline-flex;align-items:center;margin-left:6px;padding:2px 7px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:10px;font-weight:900;vertical-align:middle}
#sweRateOverlay4278{position:fixed;inset:0;z-index:999999;background:#eef5f1;overflow:auto;padding:18px}.swe-rate-shell{max-width:1080px;margin:0 auto}.swe-rate-head{background:linear-gradient(135deg,#0c1f44,#1d57c8,#0fb9dc);color:white;padding:18px 20px;border-radius:20px;display:flex;justify-content:space-between;gap:12px;align-items:center}.swe-rate-head h2{margin:0}.swe-rate-card{background:white;border:1px solid #d9e6df;border-radius:18px;padding:15px;margin-top:12px}.swe-rate-player{display:grid;grid-template-columns:minmax(150px,1.4fr) repeat(4,minmax(80px,.7fr)) minmax(135px,1fr) auto;gap:8px;align-items:end;padding:10px 0;border-top:1px solid #edf2ef}.swe-rate-player:first-child{border-top:0}.swe-rate-player label{font-size:11px;font-weight:800;color:#607067;display:grid;gap:4px}.swe-rate-player select{width:100%;padding:8px;border:1px solid #d7e2dc;border-radius:9px;background:white}.swe-rate-expired{filter:grayscale(.7);opacity:.72}.swe-rate-error{color:#b91c1c;font-weight:800;margin-top:8px}.swe-cooler-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.swe-cooler-card{border:1px solid #dce8e1;border-radius:16px;padding:14px;background:#fff}.swe-pack-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.swe-pack{border:1px solid #dce8e1;border-radius:13px;padding:11px;background:#f9fcfa}.swe-legal{font-size:12px;line-height:1.55;color:#607067;background:#f6f8f7;border:1px solid #e1e7e4;border-radius:12px;padding:11px;margin-top:12px}
.swe-rate-nav{display:grid;grid-template-columns:minmax(190px,1fr) auto;gap:10px;align-items:center}.swe-rate-nav label{display:grid;gap:4px;font-size:11px;font-weight:900;color:#345}.swe-rate-nav select{min-height:40px;padding:8px;border:1px solid #cbded4;border-radius:10px;background:#fff}.swe-rate-nav-actions{display:flex;flex-wrap:wrap;gap:7px}.swe-rate-nav-actions button{border:1px solid #cbded4;background:#fff;border-radius:999px;padding:8px 11px;font-weight:800;color:#163957}.swe-rate-nav-actions button[aria-pressed="true"]{background:#08795b;color:#fff;border-color:#08795b}.swe-rate-nav-summary{margin:9px 0 0;color:#607067;font-size:12px;font-weight:700}.swe-rate-player[hidden],.swe-rate-card[hidden]{display:none!important}
@media(max-width:820px){.swe-rate-player{grid-template-columns:1fr 1fr}.swe-rate-player>strong{grid-column:1/-1}.swe-cooler-grid,.swe-pack-grid{grid-template-columns:1fr}}
@media(max-width:620px){.swe-rate-nav{grid-template-columns:1fr}.swe-rate-nav-actions button{flex:1 1 auto}}
#sweRateOverlay4278 .swe-rate-card[data-rate-team-card]{border-top:4px solid #188cb8}#sweRateOverlay4278 .swe-rate-player{padding:14px 8px;border-radius:10px}#sweRateOverlay4278 .swe-rate-player:nth-child(even){background:#f1f7ff}#sweRateOverlay4278 [data-save-rating],#sweRateOverlay4278 [data-save-observation]{background:linear-gradient(110deg,#215bd8,#087f9d);color:#fff;border:0;min-height:44px;padding:10px 14px;border-radius:12px}#sweRateOverlay4278 button:disabled{background:#e0f2e9;color:#165c3b;opacity:1}#sweRateOverlay4278 select{min-height:44px}#sweRateOverlay4278 select:focus-visible,#sweRateOverlay4278 button:focus-visible{outline:3px solid #2563eb;outline-offset:2px}.swe-rate-status{display:block;width:fit-content;margin-top:6px;padding:4px 8px;border-radius:20px;background:#fff1cf;color:#774c00;font-size:12px}.swe-rate-status.done{background:#daf4e5;color:#17613a}
`;
    document.head.appendChild(s);
  }

  function roleOptions(v) {
    const roles = [
      ["defenseur", "Défenseur"],
      ["metronome", "Métronome"],
      ["ratisseur", "Ratisseur"],
      ["finisseur", "Finisseur"],
      ["dribbleur", "Dribbleur"],
      ["frappeur", "Frappeur"],
      ["top_player", "Top Player"],
    ];
    return roles
      .map(
        (r) =>
          '<option value="' +
          r[0] +
          '" ' +
          (r[0] === v ? "selected" : "") +
          ">" +
          r[1] +
          "</option>",
      )
      .join("");
  }
  function noteOptions(v) {
    let h = "";
    for (let i = 1; i <= 5; i++)
      h +=
        '<option value="' +
        i +
        '" ' +
        (Number(v) === i ? "selected" : "") +
        ">" +
        i +
        "</option>";
    return h;
  }
  function appreciationOptions(v) {
    const rows = [
      [1, "Dommage, il était blessé"],
      [2, "Il n’a pas bien joué du tout"],
      [3, "Ce n’était pas son jour"],
      [4, "Il a tenu son rang"],
      [5, "Il a créé la surprise"],
      [6, "Le maestro du jour"],
    ];
    return (
      '<option value="">Choisir une appréciation…</option>' +
      rows
        .map(
          (x) =>
            '<option value="' +
            x[0] +
            '" ' +
            (Number(v) === x[0] ? "selected" : "") +
            ">" +
            x[1] +
            "</option>",
        )
        .join("")
    );
  }
  let ratingBusy = false;
  async function renderRateMode() {
    if (ratingBusy) return;
    ratingBusy = true;
    try { await loadRateMode(); }
    catch (error) { console.warn('Feuille de notation indisponible', error); }
    finally { ratingBusy = false; }
  }
  async function loadRateMode() {
    const q = new URLSearchParams(location.search),
      tid = q.get("rate");
    if (!tid) return;
    const c = client();
    if (!c) return;
    const ses = await c.auth.getSession();
    if (!ses.data?.session) return;
    let overlay = E("sweRateOverlay4278");
    const sheetKey = tid + ':' + ses.data.session.user.id;
    if (overlay?.dataset.sheetKey === sheetKey) return;
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "sweRateOverlay4278";
      document.body.appendChild(overlay);
    }
    overlay.dataset.sheetKey = sheetKey;
    overlay.innerHTML =
      '<div class="swe-rate-shell"><div class="swe-rate-card">Chargement de la feuille de notation…</div></div>';
    const r = await c.rpc("get_post_tournament_rating_sheet", {
      p_tournament_id: tid,
    });
    if (r.error) {
      overlay.innerHTML =
        '<div class="swe-rate-shell"><div class="swe-rate-card"><b>Impossible d’ouvrir cette feuille de notation.</b><div class="swe-rate-error">' +
        esc(r.error.message) +
        '</div><button type="button" data-retry-rating>Réessayer</button></div></div>';
      overlay.querySelector('[data-retry-rating]').onclick = () => {
        delete overlay.dataset.sheetKey;
        renderRateMode();
      };
      return;
    }
    const d = r.data || {},
      or = await c.rpc("get_my_post_tournament_observations_v1", {
        p_tournament_id: tid,
      }),
      observations = new Map(
        (or.error ? [] : or.data || []).map((x) => [String(x.player_id), x]),
      ),
      sesn = d.session || {},
      expired =
        sesn.status !== "open" ||
        (sesn.closes_at && new Date(sesn.closes_at) <= new Date());
    const teams = Array.isArray(d.teams) ? d.teams : [];
    const myPlayerId = String(
      d.my_player_id || appState()?.myLinkedPlayerId || "",
    );
    const myTeam = teams.find((team) =>
      (team.players || []).some(
        (player) => String(player.player_id) === myPlayerId,
      ),
    );
    const myTeamId = String(d.my_team_id || myTeam?.team_id || "");
    const allPlayers = teams
      .flatMap((team) =>
        (team.players || []).map((player) => ({
          id: String(player.player_id),
          name: player.player_name || "Joueur",
          teamId: String(team.team_id || ""),
          teamName: team.team_name || "Équipe",
        })),
      )
      .filter((player) => player.id !== myPlayerId)
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    overlay.innerHTML =
      '<div class="swe-rate-shell"><div class="swe-rate-head"><div><div style="font-size:11px;font-weight:900;letter-spacing:.1em">DÉBRIEF APRÈS TOURNOI</div><h2>⭐ ' +
      esc(d.tournament?.name || "SWÉ Tournament") +
      "</h2><div>" +
      esc(d.tournament?.date || "") +
      '</div></div><button id="sweRateClose4278" type="button">Retour à SWÉ</button></div>' +
      (expired
        ? '<div class="swe-rate-card swe-rate-expired"><b>🔒 Période de notation terminée</b><div class="muted">Les notes et appréciations restent consultables mais sont définitives.</div></div>'
        : '<div class="swe-rate-card"><b>⚠️ Une notation est définitive après validation</b><div class="muted">Tes appréciations font évoluer la note de groupe du joueur. Commence par noter les joueurs « Pas encore notés », puis donne ton appréciation pour ceux « Déjà notés ». Chaque validation est définitive.</div></div>') +
      '<div class="swe-rate-card swe-rate-nav" aria-label="Navigation des joueurs à noter"><label>Aller directement à un joueur<select id="sweRateJump4278"><option value="">Choisir un joueur (A–Z)</option>' +
      allPlayers.map((player) => '<option value="' + esc(player.id) + '">' + esc(player.name) + ' — ' + esc(player.teamName) + '</option>').join("") +
      '</select></label><div><div class="swe-rate-nav-actions"><button type="button" data-rate-filter="all" aria-pressed="true">Tous les joueurs</button>' +
      (myTeamId ? '<button type="button" data-rate-filter="with">Avec moi</button><button type="button" data-rate-filter="against">Contre moi</button>' : '') +
      '</div><div id="sweRateNavSummary4278" class="swe-rate-nav-summary"></div></div></div><div id="sweRateTeams4278"></div>' +
      (expired
        ? ""
        : '<div class="swe-rate-card"><button id="sweRateComplete4278" class="primary" type="button">✅ J’ai terminé mes évaluations</button></div>') +
      "</div>";
    E("sweRateClose4278").onclick = () => {
      const u = new URL(location.href);
      u.searchParams.delete("rate");
      location.href = u.origin + u.pathname;
    };
    const host = E("sweRateTeams4278");
    host.innerHTML = teams
      .map(
        (t) =>
          '<div class="swe-rate-card ' +
          (expired ? "swe-rate-expired" : "") +
          '" data-rate-team-card="' +
          esc(t.team_id || "") +
          '"><h3 style="margin:0 0 8px">' +
          esc(t.team_name || "Équipe") +
          "</h3>" +
          (t.players || [])
            .filter((p) => String(p.player_id) !== myPlayerId)
            .map((p) => {
              const ex = p.existing || {},
                ob = observations.get(String(p.player_id));
              if (ex.rating != null)
                return (
                  '<div class="swe-rate-player" data-player="' +
                  esc(p.player_id) +
                  '" data-rate-name="' +
                  esc(p.player_name || "") +
                  '" data-rate-relation="' +
                  (myTeamId
                    ? String(p.player_id) === myPlayerId
                      ? "self"
                      : String(t.team_id) === myTeamId
                        ? "with"
                        : "against"
                    : "all") +
                  '"><strong>' +
                  esc(p.player_name) +
                  '<small class="swe-rate-status done">✓ Déjà noté</small>' +
                  '<small style="display:block;color:#607067">Note définitive : ' +
                  (Number(ex.rating)*2).toFixed(1) +
                  '/10</small></strong><label style="grid-column:span 5">Appréciation du jour<select data-k="appreciation" ' +
                  (expired || ob ? "disabled" : "") +
                  ">" +
                  appreciationOptions(ob?.appreciation_code) +
                  "</select></label>" +
                  (expired || ob
                    ? "<b>🔒 " +
                      (ob ? "Appréciation enregistrée" : "Période terminée") +
                      "</b>"
                    : '<button type="button" data-save-observation>Valider définitivement</button>') +
                  "</div>"
                );
              return (
                '<div class="swe-rate-player" data-player="' +
                esc(p.player_id) +
                '" data-rate-name="' +
                esc(p.player_name || "") +
                '" data-rate-relation="' +
                (myTeamId
                  ? String(p.player_id) === myPlayerId
                    ? "self"
                    : String(t.team_id) === myTeamId
                      ? "with"
                      : "against"
                  : "all") +
                '"><strong>' +
                esc(p.player_name) +
                '<small class="swe-rate-status">⏳ Pas encore noté</small>' +
                '</strong><label>Cardio<select data-k="cardio" ' +
                (expired ? "disabled" : "") +
                ">" +
                noteOptions(3) +
                '</select></label><label>Dribble<select data-k="dribble" ' +
                (expired ? "disabled" : "") +
                ">" +
                noteOptions(3) +
                '</select></label><label>Collectif<select data-k="collectif" ' +
                (expired ? "disabled" : "") +
                ">" +
                noteOptions(3) +
                '</select></label><label>Frappe<select data-k="frappe" ' +
                (expired ? "disabled" : "") +
                ">" +
                noteOptions(3) +
                '</select></label><label>Rôle<select data-k="role" ' +
                (expired ? "disabled" : "") +
                ">" +
                roleOptions("metronome") +
                "</select></label>" +
                (expired
                  ? ""
                  : '<button type="button" data-save-rating>Noter définitivement</button>') +
                "</div>"
              );
            })
            .join("") +
          "</div>",
      )
      .join("");
    const jump = E("sweRateJump4278");
    const summary = E("sweRateNavSummary4278");
    const filterButtons = [
      ...overlay.querySelectorAll("[data-rate-filter]"),
    ];
    let activeFilter = "all";
    const applyNavigation = () => {
      const rows = [...host.querySelectorAll(".swe-rate-player")];
      let visible = 0;
      rows.forEach((row) => {
        const show =
          row.dataset.rateRelation !== "self" &&
          (activeFilter === "all" ||
            row.dataset.rateRelation === activeFilter);
        row.hidden = !show;
        if (show) visible += 1;
      });
      host.querySelectorAll("[data-rate-team-card]").forEach((card) => {
        card.hidden = !card.querySelector(".swe-rate-player:not([hidden])");
      });
      filterButtons.forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.rateFilter === activeFilter),
        ),
      );
      if (summary)
        summary.textContent =
          visible + " joueur" + (visible > 1 ? "s" : "") + " à afficher";
    };
    filterButtons.forEach((button) => {
      button.onclick = () => {
        activeFilter = button.dataset.rateFilter || "all";
        applyNavigation();
      };
    });
    if (jump)
      jump.onchange = () => {
        const row = [...host.querySelectorAll(".swe-rate-player")].find(
          (candidate) => candidate.dataset.player === jump.value,
        );
        if (!row) return;
        activeFilter = "all";
        applyNavigation();
        row.scrollIntoView({ behavior: "smooth", block: "center" });
        row.querySelector("select:not([disabled])")?.focus({ preventScroll: true });
      };
    applyNavigation();
    if (!expired)
      host.querySelectorAll("[data-save-rating]").forEach(
        (b) =>
          (b.onclick = async () => {
            const row = b.closest("[data-player]"),
              v = (k) => row.querySelector('[data-k="' + k + '"]')?.value;
            b.disabled = true;
            const rr = await c.rpc("submit_post_tournament_player_review", {
              p_tournament_id: tid,
              p_player_id: row.dataset.player,
              p_cardio: Number(v("cardio")),
              p_dribble: Number(v("dribble")),
              p_collectif: Number(v("collectif")),
              p_frappe: Number(v("frappe")),
              p_preferred_role: v("role"),
              p_change_reason: "post_tournament",
              p_change_note: "Mise à jour depuis la feuille après tournoi",
            });
            b.disabled = false;
            if (rr.error) {
              alert(rr.error.message);
              return;
            }
            b.textContent = "Déjà noté ✓";
            b.disabled = true;
            row.querySelectorAll('select').forEach(s => { s.disabled = true; });
            const status = row.querySelector('.swe-rate-status');
            if (status) { status.textContent = '✓ Déjà noté'; status.classList.add('done'); }
          }),
      );
    if (!expired)
      host.querySelectorAll("[data-save-observation]").forEach(
        (b) =>
          (b.onclick = async () => {
            const row = b.closest("[data-player]"),
              code = Number(
                row.querySelector('[data-k="appreciation"]')?.value,
              );
            if (!code) return alert("Choisis une appréciation.");
            if (!confirm("Cette appréciation est définitive. La valider ?"))
              return;
            b.disabled = true;
            const rr = await c.rpc(
              "submit_post_tournament_player_observation_v1",
              {
                p_tournament_id: tid,
                p_player_id: row.dataset.player,
                p_appreciation_code: code,
              },
            );
            b.disabled = false;
            if (rr.error) {
              alert(rr.error.message);
              return;
            }
            b.textContent = "Appréciation enregistrée ✓";
            b.disabled = true;
            row.querySelector("select").disabled = true;
          }),
      );
    if (!expired)
      E("sweRateComplete4278").onclick = async () => {
        const b = E("sweRateComplete4278");
        b.disabled = true;
        const rr = await c.rpc("complete_post_tournament_rating_session", {
          p_tournament_id: tid,
        });
        if (rr.error) {
          b.disabled = false;
          alert(rr.error.message);
          return;
        }
        b.textContent = "Débrief terminé ✓";
      };
  }

  let coolerBusy = false,
    coolerData = null;
  let setupCheckedAt=0;
  async function renderCooler(force=false) {
    const st = appState(),
      c = client(),
      root = E("view-cooler");
    if (coolerBusy || !root?.classList.contains('active') || !st?.workspace?.id || !c || !isAdminUser())
      return;
    const workspaceId=st.workspace.id;
    if(!force && root.dataset.setupWorkspace===workspaceId && E('sweCoolerTour4278') && Date.now()-setupCheckedAt<20000)return;
    coolerBusy = true;
    try {
      const r = await c.rpc("get_admin_third_half_setup_v1", {
        p_workspace_id: st.workspace.id,
      });
      if (r.error || !root.classList.contains('active') || appState()?.workspace?.id!==workspaceId) return;
      setupCheckedAt=Date.now();
      const archives=(st.tournaments||[]).filter(t=>t.status==='finished'&&t.third_half_active&&t.workspace_id===workspaceId)
        .map(t=>({tournament_id:t.id,tournament_name:t.name,tournament_date:t.tournament_date,archive:true}))
        .sort((a,b)=>String(b.tournament_date).localeCompare(String(a.tournament_date)));
      const signature=JSON.stringify([workspaceId,r.data,archives]);
      if(root.dataset.setupSignature===signature && E('sweCoolerTour4278'))return;
      const previous=root.dataset.setupWorkspace===workspaceId?E('sweCoolerTour4278')?.value:null;
      const legacyRevolut=!root.dataset.setupWorkspace||root.dataset.setupWorkspace===workspaceId?E('sweRevolutReconcile52'):null;
      root.dataset.setupSignature=signature;root.dataset.setupWorkspace=workspaceId;
      coolerData = r.data || {};
      const live=Array.isArray(coolerData.tournaments)?coolerData.tournaments:[];
      const tours=live.concat(archives.filter(a=>!live.some(t=>t.tournament_id===a.tournament_id))),
        packs = Array.isArray(coolerData.packages) ? coolerData.packages : [];
      root.innerHTML =
        '<div class="card"><h2 class="sectiontitle">🧊 Glacière / 3e mi-temps</h2><p class="muted">Retrouve les apports et les paiements de chaque SWÉ, y compris les éditions terminées.</p><select id="sweCoolerTour4278"><option value="">Choisir un Swé</option>' +
        tours
          .map(
            (t) =>
              '<option value="' +
              esc(t.tournament_id) +
              '">' +
              esc(t.tournament_name) +
              " • " +
              esc(t.tournament_date) + (t.archive?" • Terminé":"") +
              (t.complex_name ? " • " + esc(t.complex_name) : "") +
              "</option>",
          )
          .join("") +
        '</select><div id="sweCoolerEditor4278" style="margin-top:12px"></div></div>';
      if(legacyRevolut)root.append(legacyRevolut);
      const select=E('sweCoolerTour4278');
      const selected=previous||st.activeTour;
      select.value=tours.some(t=>t.tournament_id===selected)?selected:(tours[0]?.tournament_id||'');
      select.setAttribute('aria-label','SWÉ de la glacière');
      select.onchange = drawCoolerEditor;
      drawCoolerEditor();
      function drawCoolerEditor() {
        const id = E("sweCoolerTour4278").value,
          box = E("sweCoolerEditor4278");
        if (!id) {
          box.innerHTML =
            '<div class="muted">Sélectionne un SWÉ pour consulter les participations.</div>';
          if(!tours.length)box.textContent='Aucun SWÉ avec glacière pour ce groupe.';
          return;
        }
        const t = tours.find((x) => String(x.tournament_id) === String(id));
        if(t.archive){
          const tour=st.tournaments.find(row=>row.id===id&&row.workspace_id===workspaceId);
          box.replaceChildren();
          if(tour)window.sweMountTournamentPaymentReview(box,tour,false);
          return;
        }
        const selected = new Set((t.selected_package_ids || []).map(String)),
          eligible = packs.filter(
            (p) => String(p.complex_id) === String(t.complex_id),
          );
        box.innerHTML =
          '<div class="swe-cooler-grid"><div class="swe-cooler-card"><b>💳 Ta solution de paiement</b><label class="form-field"><span>Nom de la solution</span><input id="sweCoolerProvider4278" value="' +
          esc(t.provider || "") +
          '" placeholder="Ex. Revolut, Lydia, PayPal"></label><label class="form-field"><span>Lien https://</span><input id="sweCoolerLink4278" value="' +
          esc(t.payment_link || "") +
          '" placeholder="https://..."></label><label class="form-field"><span>Montant suggéré par personne</span><input id="sweCoolerSuggested4278" type="number" min="0" step="0.50" value="' +
          Number(t.suggested_amount_cents || 0) / 100 +
          '"></label><label style="display:flex;gap:8px;align-items:center"><input id="sweCoolerShare4278" type="checkbox" ' +
          (t.share_enabled ? "checked" : "") +
          '> Autoriser le partage du lien</label></div><div class="swe-cooler-card"><b>🥤 Packs du complexe</b><div class="muted" style="margin:4px 0 9px">' +
          (t.complex_name ? esc(t.complex_name) : "Aucun complexe associé") +
          '</div><div class="swe-pack-grid">' +
          (eligible.length
            ? eligible
                .map(
                  (p) =>
                    '<label class="swe-pack"><input type="checkbox" data-pack="' +
                    esc(p.id) +
                    '" ' +
                    (selected.has(String(p.id)) ? "checked" : "") +
                    "> <b>" +
                    esc(p.name) +
                    '</b><div class="muted">' +
                    esc(p.description || "") +
                    '</div><div style="margin-top:4px"><b>' +
                    money(p.public_price_cents) +
                    "</b>" +
                    (p.contains_alcohol
                      ? ' • <span style="color:#9a3412">alcool</span>'
                      : "") +
                    "</div></label>",
                )
                .join("")
            : '<div class="muted">Aucun pack actif créé par le Super Admin pour ce complexe.</div>') +
          '</div></div></div><label class="form-field"><span>Message / précision</span><textarea id="sweCoolerNotes4278" rows="2">' +
          esc(t.notes || "") +
          '</textarea></label><div class="row" style="gap:8px;flex-wrap:wrap"><button id="sweCoolerSave4278" class="primary" type="button">💾 Enregistrer</button>' +
          (t.payment_link
            ? '<button id="sweCoolerCopy4278" type="button">📋 Copier le lien</button><button id="sweCoolerWa4278" type="button">WhatsApp</button>'
            : "") +
          '</div><div class="swe-legal"><b>À propos des paiements et des packs</b><br>SWÉ Tournament fournit uniquement un outil d’organisation et de partage. Le lien de paiement est renseigné et administré par l’organisateur : les fonds transitent directement vers la solution externe qu’il choisit. SWÉ Tournament n’encaisse, ne conserve et ne rembourse pas ces sommes. Les packs sont proposés par le complexe ou le prestataire concerné ; leurs prix, disponibilités, contenus et conditions de remise relèvent de ce professionnel. Si un pack comprend de l’alcool, sa vente ou sa remise relève exclusivement du vendeur, dans le respect de la réglementation applicable. SWÉ Tournament ne vend pas d’alcool.</div>';
        const reviewed=(st.tournaments||[]).find(tour=>tour.id===id);
        if(reviewed){
          const payments=document.createElement('section');payments.className='player';
          box.prepend(payments);
          window.sweMountTournamentPaymentReview(payments,reviewed,false);
        }
        E("sweCoolerSave4278").onclick = async () => {
          const ids = [...box.querySelectorAll("[data-pack]:checked")].map(
              (x) => x.dataset.pack,
            ),
            b = E("sweCoolerSave4278");
          b.disabled = true;
          const rr = await c.rpc("admin_save_third_half_setup_v1", {
            p_tournament_id: id,
            p_status: "open",
            p_provider: E("sweCoolerProvider4278").value,
            p_payment_link: E("sweCoolerLink4278").value,
            p_target_amount_cents: 0,
            p_collected_amount_cents: 0,
            p_suggested_amount_cents: Math.round(
              (Number(E("sweCoolerSuggested4278").value) || 0) * 100,
            ),
            p_notes: E("sweCoolerNotes4278").value,
            p_share_enabled: E("sweCoolerShare4278").checked,
            p_selected_package_ids: ids,
          });
          b.disabled = false;
          if (rr.error) {
            alert(rr.error.message);
            return;
          }
          if (typeof toast === "function") toast("3e mi-temps enregistrée ✅");
          await renderCooler(true);
        };
        E("sweCoolerCopy4278") &&
          (E("sweCoolerCopy4278").onclick = async () => {
            await navigator.clipboard.writeText(t.payment_link);
            if (typeof toast === "function") toast("Lien copié ✅");
          });
        E("sweCoolerWa4278") &&
          (E("sweCoolerWa4278").onclick = () =>
            window.open(
              "https://wa.me/?text=" +
                encodeURIComponent("3e mi-temps SWÉ : " + t.payment_link),
              "_blank",
              "noopener",
            ));
      }
    } finally {
      coolerBusy = false;
    }
  }

  async function renderEvaluationProgress4278() {
    if (window.__SWE_PLAYER_ACTIVITY_ATTENDANCE_4393 || !isAdminUser()) return;
    const st = appState(),
      c = client(),
      box = E("homeCoorgVotes");
    if (!st?.workspace?.id || !c || !box) return;
    const pr = await c.rpc("get_admin_evaluation_progress_v1", {
      p_workspace_id: st.workspace.id,
    });
    if (pr.error) return;
    const prog = Array.isArray(pr.data) ? pr.data : [],
      pmap = new Map(prog.map((x) => [String(x.evaluator_user_id), x])),
      activePlayers = (st.players || []).filter(
        (p) => p.active !== false && p.is_group_member !== false,
      ),
      adminId = st.session?.user?.id,
      adminLinked = st.myLinkedPlayerId,
      adminPlayer = (st.players || []).find(
        (p) => String(p.id) === String(adminLinked || ""),
      );
    const staff = [
      {
        user_id: adminId,
        linked_player_id: adminLinked,
        label: (adminPlayer?.name || "Administrateur") + " • Président",
      },
      ...(st.coorgs || [])
        .filter((x) => x.active !== false)
        .map((x) => ({
          user_id: x.user_id,
          linked_player_id: x.linked_player_id,
          label:
            (st.players || []).find(
              (p) => String(p.id) === String(x.linked_player_id || ""),
            )?.name || String(x.email || "Co-gestionnaire").split("@")[0],
        })),
    ];
    const rows = staff
      .filter((x) => x.user_id)
      .map((x) => {
        const p = pmap.get(String(x.user_id)),
          max = activePlayers.filter(
            (pl) => String(pl.id) !== String(x.linked_player_id || ""),
          ).length,
          count = Number(p?.evaluated_players || 0);
        return { ...x, max, count };
      })
      .sort(
        (a, b) => b.count - a.count || a.label.localeCompare(b.label, "fr"),
      );
    const total = prog.reduce(
      (n, x) => n + Number(x.evaluations_count || 0),
      0,
    );
    box.innerHTML =
      '<div class="swe-eval-summary"><div class="swe-eval-kpi"><b>' +
      Math.max(...rows.map((r) => r.count), 0) +
      '</b><small>meilleure couverture</small></div><div class="swe-eval-kpi"><b>' +
      activePlayers.length +
      '</b><small>joueurs du groupe</small></div><div class="swe-eval-kpi"><b>' +
      total +
      "</b><small>évaluations enregistrées</small></div></div>" +
      rows
        .map((r) => {
          const pct = r.max
            ? Math.min(100, Math.round((r.count * 100) / r.max))
            : 0;
          return (
            '<div class="swe-eval-row"><div><b>' +
            esc(r.label) +
            '</b></div><div><div class="swe-eval-bar"><span style="width:' +
            pct +
            '%"></span></div></div><div><b>' +
            r.count +
            "</b> / " +
            r.max +
            "</div></div>"
          );
        })
        .join("");
  }

  function markPresident() {
    const root = E("view-matches"),
      st = appState();
    if (!root || !st) return;
    const pid = st.myLinkedPlayerId,
      pl = (st.players || []).find((x) => String(x.id) === String(pid || ""));
    if (!pl) return;
    const name = String(pl.name || "").trim();
    if (!name) return;
    [...root.querySelectorAll("span,b,strong,td,div")].forEach((el) => {
      if (
        el.dataset.swePresident ||
        el.children.length ||
        el.closest("select,option,button")
      )
        return;
      if ((el.textContent || "").trim() !== name) return;
      el.dataset.swePresident = "1";
      const b = document.createElement("span");
      b.className = "swe-president-badge";
      b.textContent = "👑 Président";
      el.appendChild(b);
    });
  }

  function bindRatingLinks() {
    document.querySelectorAll("[data-open-sheet]").forEach((b) => {
      if (b.dataset.swe4278) return;
      b.dataset.swe4278 = "1";
      b.onclick = () => {
        const u = new URL(location.href);
        u.searchParams.set("rate", b.dataset.openSheet);
        location.href = u.toString();
      };
    });
  }
  async function apply() {
    style();
    bindRatingLinks();
    markPresident();
    await renderRateMode();
    if (E("sweRateOverlay4278")) E("sweRatingOverlay")?.remove();
    await renderCooler();
    await renderEvaluationProgress4278();
  }
  new MutationObserver(() => {
    if (E("sweRateOverlay4278")) E("sweRatingOverlay")?.remove();
  }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === "loading")
    document.addEventListener(
      "DOMContentLoaded",
      () => setTimeout(apply, 250),
      { once: true },
    );
  else setTimeout(apply, 120);
  [700, 1600, 3200].forEach((ms) => setTimeout(apply, ms));
  document.addEventListener("swe:page-view", () => { if (E("view-cooler")?.classList.contains("active"))renderCooler(); });
  document.addEventListener("swe:rendered", () => setTimeout(apply, 100));
  document.addEventListener("click", (e) => {
    if (
      e.target.closest?.(
        '[data-view="cooler"],[data-view="matches"],[data-view="home"]',
      )
    )
      setTimeout(apply, 140);
  });
  window.addEventListener("pageshow", () => setTimeout(apply, 120));
})();
