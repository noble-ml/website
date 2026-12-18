// Links use clean addresses such as /research, which the web server resolves. When the site
// is opened straight from a folder there is no server, so point links at the files instead.
if (location.protocol === 'file:') {
  document.querySelectorAll('a[href]').forEach((a) => {
    const [, path, rest] = a.getAttribute('href').match(/^([^?#]*)(.*)$/);
    if (!path || /^[a-z]+:/i.test(path)) return;
    if (path.endsWith('/')) a.setAttribute('href', path + 'index.html' + rest);
    else if (!path.split('/').pop().includes('.')) a.setAttribute('href', path + '.html' + rest);
  });
}
