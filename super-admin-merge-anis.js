(() => {
  const button = document.getElementById('mergeAnisU15');
  const status = document.getElementById('mergeAnisStatus');
  if (!button || !status) return;
  button.addEventListener('click', async () => {
    if (!window.confirm('Transférer les 10 lignes de match et le but vers Anis U15, puis supprimer la fiche archivée « Anis » ?')) return;
    button.disabled = true;
    status.textContent = 'Fusion en cours…';
    try {
      const client = typeof sb !== 'undefined' ? sb : window.sb;
      if (!client) throw new Error('Reconnecte-toi à la super administration.');
      const { error } = await client.rpc('super_admin_merge_anis_u15');
      if (error) throw error;
      status.textContent = 'Fusion terminée. Les 10 lignes de match et le but sont sur Anis U15. Le doublon a été supprimé.';
      button.hidden = true;
    } catch (error) {
      status.textContent = error.code === 'P0002'
        ? 'Aucun doublon archivé Anis à fusionner avec Anis U15.'
        : 'Fusion non confirmée. ' + error.message;
      button.disabled = false;
    }
  });
})();