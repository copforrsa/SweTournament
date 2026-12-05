// Both administration pages use their existing authenticated Supabase client.
window.mountPlayerMerge = function mountPlayerMerge(host, getPlayers, merge, onComplete) {
  host.innerHTML = '<details class="card"><summary><strong>Fusionner deux joueurs</strong></summary><p>Les deux fiches doivent désigner la même personne.</p><label>Doublon à supprimer <select></select></label><label>Fiche à conserver <select></select></label><button type="button" class="btn primary" disabled>Fusionner les fiches</button><p role="status"></p></details>';
  const [source, target] = host.querySelectorAll('select');
  const button = host.querySelector('button');
  const status = host.querySelector('[role="status"]');
  const details = host.querySelector('details');
  let players, loading = false;
  const label = p => [p.name, p.workspace_name, p.group_player_code || p.id, p.active === false ? 'Inactif' : ''].filter(Boolean).join(' · ');
  function fill(select, list) {
    select.replaceChildren(new Option('Choisir un joueur', ''));
    for (const p of list) select.add(new Option(label(p), p.id));
  }
  details.ontoggle = async () => {
    if (!details.open || players || loading) return;
    loading = true;
    try {
      players = (await getPlayers()).slice().sort((a,b) => a.name.localeCompare(b.name,'fr'));
      fill(source, players);
      source.onchange();
    } catch (error) { status.textContent = error.message; }
    finally { loading = false; }
  };
  source.onchange = () => {
    const from = players.find(p => p.id === source.value);
    fill(target, from ? players.filter(p => p.workspace_id === from.workspace_id && p.id !== from.id) : []);
    target.disabled = !from;
    button.disabled = true;
  };
  target.onchange = () => { button.disabled = !source.value || !target.value; };
  button.onclick = async () => {
    const from = players.find(p => p.id === source.value), to = players.find(p => p.id === target.value);
    if (!from || !to || !confirm('Transférer l’historique de « ' + label(from) + ' » vers « ' + label(to) + ' », puis supprimer « ' + label(from) + ' » ?')) return;
    button.disabled = source.disabled = target.disabled = true;
    status.textContent = 'Fusion en cours…';
    let result;
    try { result = await merge(from.id, to.id); }
    catch (error) {
      status.textContent = error.message;
      button.disabled = source.disabled = target.disabled = false;
      return;
    }
    players = players.filter(p => p.id !== from.id);
    fill(source, players);
    source.disabled = false;
    source.onchange();
    status.textContent = 'Fusion terminée vers ' + to.name + ' · lignes de match : ' + result.matches + ' · buts : ' + result.goals + ' · passes : ' + result.assists + '.';
    await onComplete(from.id);
  };
};
