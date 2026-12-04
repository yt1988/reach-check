# Decisions

Why Reach Check is built the way it is technically, and what was tested and dropped. The code comments say what the
code does; this says why, so that nobody re-runs an experiment that already failed.

## The server (server/)

- **Depth, not breadth.** One machine can't tell what another country sees; Globalping's 16 regions do that. The
  server adds what neither the browser nor Globalping can: what a non-web service says on its port, the full TLS
  chain and why it isn't trusted, and UDP. Ping, traceroute and MTR stay with Globalping: run from the region that
  failed, they say more than one fixed point.
- **Globalping is still called from the browser, not through the server.** Each visitor spends their own allowance
  (250 region checks an hour per IP). Proxied, every visitor would share the server's single allowance.
- **QUIC: a real handshake, not version negotiation.** The first version sent a packet with a reserved QUIC version,
  which every server should answer with its version list (RFC 9000 §6). Google does; Cloudflare doesn't, so
  `cloudflare-quic.com` looked silent. It now does a real QUIC handshake (quic-go, ALPN h3, the name as SNI) and closes
  it. Any QUIC answer, a refused handshake included, counts as "answered".
- **ICMP "port unreachable" is not always the host's word.** Cloudflare's edge answers non-QUIC UDP on 443 (a DNS
  query, a Steam ping) with port unreachable, while QUIC on the same port works. So QUIC goes first, and the first real
  answer wins; "closed" is only reported when nothing answered before the ICMP came.
- **UDP "silent" proves nothing**, and the page says so. WireGuard and most games answer only a message they
  recognise. The hellos sent (QUIC, DNS, Minecraft Bedrock's unconnected ping, Steam's A2S_INFO) cover the services
  that do answer strangers.
- **Only the handshake, never a payload.** TCP: read what the service says first; if it waits, offer a TLS
  ClientHello and read what comes back. No HTTP request, no login attempt.
- **Names are resolved at public resolvers** (1.1.1.1, 8.8.8.8, 9.9.9.9), not the machine's own: a cloud network's
  resolver answers internal names. The address checked is the one connected to, so a name can't change its answer in
  between (DNS rebinding).
- **Never a private, reserved or own address**, checked twice: in the program (`addrKind` in server/addr.go) and by
  the kernel (`IPAddressDeny=` in the unit). The cloud metadata addresses 169.254.169.254 and fd00:ec2::254 fall in
  these ranges. A fake-ip range (198.18.0.0/15) is refused too.
- **Limits** (server/limits.go): 10 checks and 5 different targets an hour per visitor (an IPv6 visitor by their /64);
  30 connections an hour to one address, whoever asks; 60 a minute and 1000 an hour for the whole site; 16 at once.
  An answer is reused for 5 minutes, so repeats don't reach the target again. The visitor's 10 roughly match what
  Globalping lets them run in an hour (13 checks of 16 regions).
- **Nothing is kept.** No access log (`StandardOutput=null`, `LogLevelMax=err`). Visitors are counted by a keyed hash
  of their IP, with a key made at start that never leaves memory.
- **No proxy in front.** Visitors connect directly (a CDN proxy would hide their IPs and the limits would count the
  proxy). The default port, 2096, is one Cloudflare also proxies, should a deployment want that anyway.

## The page

- **Result links use 1ms.dog's shared codec** (`public/assets/share/codec.js`, copied byte for byte; the page and the
  Worker import the same file). Version 1 links were bare `CompressionStream("deflate-raw")`, which Chrome before 103
  and Safari before 16.4 don't have: making a link threw there. Version 2 compresses where it can and otherwise writes
  the JSON uncompressed, marked by its first letter (`z` / `u`); version 1 links are still read. A browser that can't
  decompress a link says so instead of showing an empty result (the Worker's preview title still works).
- **The page's script is built for ES2019** (esbuild in `scripts/build.mjs`): `?.` and `??` in the source would
  be a syntax error in Chrome 79 / Safari 13 era browsers and stop the whole page.
- **A target that resolves to a private address.** Globalping refuses such targets with "Private IP
  ranges are not allowed" and no address, so the page used to say only "unreachable from outside". It now treats that
  message as its own outcome and takes the address from our server, which resolves the name but doesn't connect.
- **UDP checks have no share link or invite.** The result is the server's alone: there are no regions for the card,
  the Worker titles only TCP verdicts, and a friend's browser can't add a UDP view.
- **The server's answer travels in a result link** (field `s`); links made before it have none, and then the row isn't
  drawn.
- **Plurals**: sentences with a number have `key_one` (and `_few` in Russian), chosen with
  `Intl.PluralRules`, in the page and in the Worker's preview titles. Chinese, Japanese and Korean repeat the sentence.
- **Region names** come from the browser (`Intl.DisplayNames`), except Taiwan's, which is a fixed table
  ("Taiwan, China" / 中国台湾 …) kept in line by a test.
- **The share card never cuts text short**: the title shrinks, then wraps to two lines; the target sits
  right under it; region names are short ("Los Angeles, US"); fewer columns when a name doesn't fit.
- **The way on to Global Ping**: after a check, the region table's heading carries "See ping latency from these
  regions" — the same target and the same 16 regions, but timed with 16 ICMP packets instead of one HTTP request.
  Its address is the shell's `<meta name="ping">`, and the target goes in `?t=`: a self-hosted copy (no shell) shows
  no link, a UDP check (no region rows) hides it, and so does a private or CGNAT address, which Ping refuses exactly as
  our probes do. (Audit 1ms-shell#93, item 1.)
- **The table's heading is translated at runtime too.** `h_regions` was a build-only string (the page ships it as static
  HTML), but `drawRegions()` writes it into the heading after every check, so the heading showed the key itself. It
  ships in the browser's strings now, and a test fails if the page's `t()` reads any build-only key.
- **A `main` landmark.** The page's content cards sit in `<main id="main">`, with `tabindex="-1"` so a skip link can
  move focus there. The link itself belongs to the shell: 1ms.dog prepends its navigation bar to `<body>`, so a skip
  link written in the tool would come after the whole bar; the shell's header carries it once for every tool and
  points at `#main`. (#136, item 3.)

- **On a touch screen the footer's GitHub link is 32px tall, its line box still 19px.** It is the footer's only
  independent link (the Globalping source is a link inside a sentence, which the contract exempts); `min-height: 32px`
  with a negative margin makes the target index-finger-sized without moving anything visible. (1ms-shell#93, item 5.)
- **A pasted target is read by its parts.** A URL's path, query and fragment are not checked: `https://host:8443/a?b`
  checks `host` on 8443. A port written in it fills the port field (visible and editable) and wins over the scheme;
  without one, https means 443, http 80, and a bare host takes the service's own port. `host:port/path`, a bare host
  and `[::1]:443` read the same way; what can't be read (`localhost`, `example.com:abc`, a port of 0 or 70000) is
  refused rather than guessed at.
- **A pasted target is read at once**, not only on submit: the address field keeps the bare host and the port field
  gets the port it named, on paste, on leaving the field and again before a check — never on each keystroke, which
  would rewrite `https://` as it is being typed. A reading that fails leaves the text exactly as typed, and the message
  on submit explains it. A target that names a port writes it into the port field over whatever was there — a new
  target replaces the old one, port and all — and one with a scheme but no port writes that scheme's port (https 443,
  http 80), so the field never disagrees with what was pasted; a bare host writes no port and a port typed afterwards
  stays, since every later reading of a bare host has no port to write. The field shows a bare host, so the scheme the
  target came with is kept beside it: the check speaks it (an `https` URL on an odd port is still measured over
  HTTPS), and an "ask a friend" link carries it in `t`. A URL of our own with `?t=` is read as the target it names,
  with its `p` as the port.
- **The addresses behind a name are the ones the run measured**: the probes' `resolvedAddress` and our servers'
  `addrs`, never a second resolver, so the panel under the table's heading names exactly the addresses that were
  tried, and every row shows the address it used. Each is read on one line — flag, country, network, address, parted by
  the same dot — with the network a link to ASN Lookup's `/AS<number>` (its own page for the number; `/as/<number>/`
  only redirects there) and the address a link to `/ip/<ip>`. Both origins come from the shell's `<meta name="asn">`,
  as the lookup does. A long network name wraps and the address goes on from there, never breaking itself; a lookup
  that fails or knows nothing leaves the address alone, unlinked, and more than three are folded behind "N more". An
  IP target has no such lookups of its own shown per row: the target is the address.
- **Globalping's allowance is checked before a run**: `GET /v1/limits` gives what's left, and one outside check costs
  16. With less than that it isn't submitted at all (a run that starts and is cut off leaves a table of empty rows);
  this browser and our servers run alone, the legend, source and progress are hidden, and one line says for how long.
  The verdict, the result link (its `r` empty, `x` the minutes) and the card cover only what ran, and the Worker's
  preview titles carry the four `v_srv_*` verdicts. An allowance that can't be read keeps the old path.
- **A country that leaves the list takes its built pages with it.** The build writes files, so a country removed from
  `src/regions.json` left `public/<continent>/<cc>/` and its copy under every language reachable, listed by neither
  the sitemap nor the navigation but still served. Each build now compares the page folders it owns — the continent
  folders under `public/` and under each language — with the list, removes the folders the list no longer generates,
  and reports them from `--check` so `npm test` fails rather than shipping an orphan. Only those folders are scanned;
  `assets/`, `flags/` and `og/` are never touched. The navigation's country count comes from the same list instead of
  a number written down once (86, stale once the list reached 87).
