// When LMI puts the booklet in an iframe (&embed=1): hide our bar and tell the host page our height.
// Host snippet (on the LMI page):
//   window.addEventListener('message', (e) => {
//     if (e.origin === 'https://tushhr.github.io' && e.data?.type === 'instruction-booklet:height')
//       document.getElementById('ib-frame').style.height = e.data.height + 'px';
//   });

let observer = null;

export function setupEmbed(on) {
  document.body.classList.toggle('embed', on);
  if (!on || window.parent === window) { observer?.disconnect(); observer = null; return; }
  if (observer) return;
  let last = 0;
  const send = () => {
    const height = Math.ceil(document.documentElement.scrollHeight);
    if (height !== last) { last = height; window.parent.postMessage({ type: 'instruction-booklet:height', height }, '*'); }
  };
  observer = new ResizeObserver(send);
  observer.observe(document.body);
  send();
}
