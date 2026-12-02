// A local proxy for Hutch (the toolchain of Electrobun) in cloud sessions.
// Hutch cannot open a tunnel through the HTTPS proxy of the session. So it asks
// for each https download as plain http. This proxy gets the download over
// https, through the proxy of the session, and gives it back. session-start.sh
// runs it.

const port = Number(process.argv[2] ?? 18080);

Bun.serve({
  port,
  idleTimeout: 255,
  async fetch(req) {
    // A tunnel is not possible here, so Hutch uses plain requests.
    if (req.method === 'CONNECT') return new Response(null, { status: 405 });
    const res = await fetch(req.url.replace(/^http:/u, 'https:'), {
      method: req.method,
      headers: req.headers,
      redirect: 'manual'
    });
    // fetch decoded the body, so its old encoding and length are wrong.
    const headers = new Headers(res.headers);
    for (const h of [
      'content-encoding',
      'content-length',
      'transfer-encoding'
    ]) {
      headers.delete(h);
    }
    return new Response(await res.arrayBuffer(), {
      status: res.status,
      headers
    });
  }
});
