function installExhibitionShare(image, isDrawing) {
  const button = document.getElementById('exhibition-share');
  button.hidden = !isDrawing || !image.src.startsWith('data:image/png;base64,');
  button.onclick = !button.hidden ? async () => {
    const file = new File([Uint8Array.from(atob(image.src.split(',')[1]), byte => byte.charCodeAt(0))],
      'DODI-drawing.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: '내가 그린 도디 친구' });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  } : null;
}
