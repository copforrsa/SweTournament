// Both administration pages supply their own authenticated merge operation.
window.mountPlayerMerge = function mountPlayerMerge(host, getPlayers, merge, onComplete) {
  if (!document.querySelector('link[data-player-merge-style]')) {
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = '/player-merge.css?v=keep-player';
    style.dataset.playerMergeStyle = '';
    document.head.append(style);
  }
  host.innerHTML = `
    <details class="player-merge">
      <summary>
        <span><strong>Fusionner deux fiches de joueur</strong>
          <small>Regroupe les données d’une même personne sur la fiche de ton choix.</small></span>
      </summary>
      <div class="pm-body">
        <div class="pm-pair">
          <div class="pm-role pm-keep">
            <label><strong>Fiche à conserver</strong><span>Elle recevra l’historique du doublon.</span>
              <select aria-label="Fiche à conserver" disabled><option value="">Choisir la fiche à conserver</option></select>
            </label>
            <div class="pm-identity" hidden><strong>Tu conserveras cette fiche</strong><b></b><small></small></div>
          </div>
          <div class="pm-role pm-remove">
            <label><strong>Doublon à supprimer</strong><span>Cette fiche sera supprimée après le transfert.</span>
              <select aria-label="Doublon à supprimer" disabled><option value="">Choisir le doublon</option></select>
            </label>
            <div class="pm-identity" hidden><strong>Ce doublon sera supprimé</strong><b></b><small></small></div>
          </div>
        </div>
        <p class="pm-outcome" aria-live="polite" hidden></p>
        <div class="pm-actions">
          <button type="button" class="pm-secondary" data-edit hidden>Modifier mon choix</button>
          <button type="button" class="pm-primary" data-submit disabled>Vérifier la fusion</button>
        </div>
        <p class="pm-status" role="status"></p>
      </div>
    </details>`;
  const details = host.querySelector('details');
  const keep = host.querySelector('.pm-keep select');
  const remove = host.querySelector('.pm-remove select');
  const submit = host.querySelector('[data-submit]');
  const edit = host.querySelector('[data-edit]');
  const outcome = host.querySelector('.pm-outcome');
  const status = host.querySelector('[role="status"]');
  let players, loading = false, saving = false, reviewing = false;

  const identifiers = p => [p.group_player_code || p.id, p.workspace_name, p.active === false ? 'Inactif' : ''].filter(Boolean).join(' · ');
  const label = p => [p.name, identifiers(p)].join(' · ');
  function fill(select, rows) {
    select.length = 1;
    select.value = '';
    for (const p of rows) select.add(new Option(label(p), p.id));
  }
  function setStatus(message, kind = '') {
    status.textContent = message;
    status.dataset.kind = kind;
  }
  function renderChoice() {
    const target = players?.find(p => p.id === keep.value);
    const source = players?.find(p => p.id === remove.value);
    const valid = source && target && source.id !== target.id && source.workspace_id === target.workspace_id;
    for (const [select, player] of [[keep, target], [remove, source]]) {
      const role = select.closest('.pm-role');
      role.querySelector('label').hidden = reviewing;
      const identity = role.querySelector('.pm-identity');
      identity.hidden = !reviewing;
      if (reviewing) {
        identity.querySelector('b').textContent = player.name;
        identity.querySelector('small').textContent = identifiers(player);
      }
    }
    outcome.replaceChildren();
    outcome.hidden = !valid;
    if (valid) {
      const fromName = document.createElement('strong');
      const toName = document.createElement('strong');
      fromName.textContent = source.name;
      toName.textContent = target.name;
      outcome.append('La fiche ', toName, ' récupérera l’historique du doublon ', fromName, '.');
      if (reviewing) outcome.append(' La suppression du doublon est définitive.');
    }
    submit.textContent = reviewing ? 'Confirmer la fusion' : 'Vérifier la fusion';
    submit.disabled = !valid || saving;
    edit.hidden = !reviewing;
    edit.disabled = saving;
  }
  keep.onchange = () => {
    const target = players.find(p => p.id === keep.value);
    const duplicates = target ? players.filter(p => p.id !== target.id && p.workspace_id === target.workspace_id) : [];
    fill(remove, duplicates);
    remove.disabled = !duplicates.length;
    setStatus(target && !duplicates.length ? 'Aucune autre fiche dans ce groupe.' : '');
    renderChoice();
  };
  remove.onchange = () => { setStatus(''); renderChoice(); };
  details.ontoggle = async () => {
    if (!details.open || players || loading) return;
    loading = true;
    setStatus('Chargement des joueurs…');
    try {
      players = (await getPlayers()).slice().sort((a, b) => label(a).localeCompare(label(b), 'fr'));
      fill(keep, players);
      keep.disabled = !players.length;
      setStatus(players.length ? '' : 'Aucune fiche joueur disponible.');
    } catch (error) {
      setStatus((error.message || 'Chargement impossible.') + ' Referme puis rouvre le formulaire pour réessayer.', 'error');
    } finally { loading = false; }
  };
  edit.onclick = () => {
    if (saving) return;
    reviewing = false;
    setStatus('');
    renderChoice();
    keep.focus();
  };
  submit.onclick = async event => {
    if (saving || submit.disabled || event.detail > 1) return;
    const source = players.find(p => p.id === remove.value);
    const target = players.find(p => p.id === keep.value);
    if (!source || !target || source.id === target.id || source.workspace_id !== target.workspace_id) return;
    if (!reviewing) {
      reviewing = true;
      renderChoice();
      // A second click or Enter on the first action must not confirm the merge.
      edit.focus();
      return;
    }
    saving = true;
    renderChoice();
    setStatus('Transfert en cours…');
    let result;
    try {
      result = await merge(source.id, target.id);
    } catch (error) {
      saving = false;
      renderChoice();
      setStatus(error.message || 'Fusion impossible. Vérifie les fiches et réessaie.', 'error');
      return;
    }
    players = players.filter(p => p.id !== source.id);
    saving = reviewing = false;
    fill(keep, players);
    keep.onchange();
    const count = (n, singular, plural) => n + ' ' + (n > 1 ? plural : singular);
    setStatus('Fusion terminée. Fiche conservée : ' + label(target) + '. Doublon supprimé : ' + label(source) +
      '. Historique transféré : ' + count(result.matches, 'ligne de match', 'lignes de match') + ', ' +
      count(result.goals, 'but', 'buts') + ' et ' + count(result.assists, 'passe', 'passes') + '.' +
      (result.wrapped ? ' ' + count(result.wrapped, 'bilan Wrapped transféré.', 'bilans Wrapped transférés.') : ''), 'success');
    try { await onComplete(source.id); }
    catch (_) { status.append(' Actualise l’annuaire pour voir la liste à jour.'); }
  };
};
