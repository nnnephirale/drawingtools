/* ════════════════════════════════════════════════════════════════════
   images in
   ════════════════════════════════════════════════════════════════════ */
// picked, dropped or pasted, an image comes in as a layer of its own (62-references)
const loadImageFile = file => loadRefFile(file, true);
$('#btnImage').onclick = () => $('#file').click();
$('#file').onchange = e => { loadImageFile(e.target.files[0]); e.target.value = ''; };
{
  const veil = $('#veil'); let depth = 0;
  addEventListener('dragenter', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { depth++; veil.classList.add('on'); e.preventDefault(); } });
  addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) veil.classList.remove('on'); });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => { e.preventDefault(); depth = 0; veil.classList.remove('on'); loadImageFile(e.dataTransfer.files[0]); });
  addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/')); if (f) loadImageFile(f); });
}

