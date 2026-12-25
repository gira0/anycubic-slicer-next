// Injected into the patched Workbench page: shows the frames that the headless
// relay browser sends to the helper, inside the slicer's own camera box.
(function (cv) {
  let img = null, timer = null;
  const q = () => '?t=' + encodeURIComponent(cv.token);

  function remove() {
    clearInterval(timer);
    timer = null;
    if (!img) return false;
    img.removeAttribute('src');  // ends the stream connection
    img.remove();
    img = null;
    return true;
  }

  const stop = () => fetch(cv.url + '/stop', {method: 'POST', headers: {'X-Camview-Token': cv.token}}).catch(() => {});

  cv.hide = () => { if (remove()) stop(); };

  cv.show = (vm) => {
    remove();
    const video = vm.$refs.remoteView;
    if (!vm.isConnecting || !video) { stop(); return; }  // stopped meanwhile
    img = document.createElement('img');
    img.alt = '';
    img.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain;background:#000;pointer-events:none;visibility:hidden';
    img.src = cv.url + '/stream' + q();
    video.parentNode.insertBefore(img, video.nextSibling);
    const mine = img, started = Date.now();
    timer = setInterval(async () => {
      let s;
      try { s = await (await fetch(cv.url + '/state' + q(), {cache: 'no-store'})).json(); } catch (e) { s = {error: true}; }
      if (img !== mine) return;
      if (!mine.isConnected) { cv.hide(); return; }
      if (s.live) {
        mine.style.visibility = 'visible';
        vm.isConnecting = false;
        vm.isPlaying = true;
      } else if (s.error || (!vm.isPlaying && Date.now() - started > 45000)) {
        vm.handleStop();
        cv.hide();
        vm.tipsNum = 2;
      }
    }, 700);
  };
})(window.__CAMVIEW);
