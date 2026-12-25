// Injected into the patched Workbench page: shows the frames that the headless
// relay browser sends to the helper, inside the slicer's own camera box.
(function (cv) {
  let img = null, timer = null, retries = 0;
  const STALL_MS = 10000, CONNECT_MS = 45000, STABLE_MS = 60000, MAX_RETRIES = 5;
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
    let liveSince = 0, lastLive = 0;
    timer = setInterval(async () => {
      let s;
      try { s = await (await fetch(cv.url + '/state' + q(), {cache: 'no-store'})).json(); } catch (e) { s = {error: true, why: 'status check failed: ' + e.message}; }
      if (img !== mine) return;
      if (!mine.isConnected) { cv.hide(); return; }
      const now = Date.now();
      if (s.live) {
        liveSince = liveSince || now;
        lastLive = now;
        if (now - liveSince > STABLE_MS) retries = 0;
        mine.style.visibility = 'visible';
        vm.isConnecting = false;
        vm.isPlaying = true;
        return;
      }
      liveSince = 0;
      const stalled = lastLive ? now - lastLive > STALL_MS : now - started > CONNECT_MS;
      if (!s.error && !stalled) return;
      const why = s.why || (s.error ? 'the stream reported an error' : 'no frames');
      fetch(cv.url + '/log', {method: 'POST', headers: {'X-Camview-Token': cv.token}, body: 'page gives up on this session: ' + why}).catch(() => {});
      // A stream that was running (or is being restored) gets a new session, the
      // same as stop and play; a first attempt that fails shows the error.
      const again = (lastLive || retries) && retries < MAX_RETRIES;
      vm.handleStop();  // also removes the image and ends this timer
      cv.hide();
      if (again) {
        retries += 1;
        console.log('camview: reconnecting, attempt ' + retries);
        vm.handlePlay();
      } else {
        retries = 0;
        vm.tipsNum = 2;
      }
    }, 700);
  };
})(window.__CAMVIEW);
