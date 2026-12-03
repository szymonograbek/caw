# Homelab PC Research

I'm thinking about buying a homelab PC, under 2k PLN, needs to be able to run HA and host some of my web apps.

## Findings

_Researched 2 December 2026. Prices are from Allegro and Ceneo on that day and change often._

### Recommendation

**Buy a used Dell OptiPlex 7080 Micro (i5-10500T, 16 GB, 512 GB) for about 1,700 zł and run Proxmox VE on it.** It has the most CPU headroom in the budget: 6 cores and 12 threads, two RAM slots that take up to 64 GB, and about 11 W at idle. Home Assistant OS runs as a VM, and your web apps go in an LXC container or a Docker VM next to it.

**For the lowest price:** a used Lenovo ThinkCentre M720q Tiny (i5-8400T, 16 GB, 512 GB) costs about **1,080 zł**. It handles HA and several web apps easily. It also has a PCIe riser slot, so you can add a 2.5 GbE or dual-port network card later. The ~600 zł you save would buy a second NVMe drive for backups or a small UPS.

New N-series mini PCs are no longer the bargain they were, because RAM prices have pushed 16 GB models above ~1,600 zł. Only the barebones ASUS NUC 14 Essential (N150) is still cheap, and it ships with a 128 GB SSD.

### Comparison

| Option                                             | CPU / RAM / SSD                                     | Price (2 Dec 2026)                                                                                                                            | Idle power                                                                                                                                                                                                    | Pros                                                         | Cons                                                         |
| -------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------ |
| **Dell OptiPlex 7080 Micro** (used, ex-lease)      | i5-10500T 6C/12T, 16 GB DDR4 (max 64), 512 GB NVMe  | [1,677 zł](https://allegro.pl/produkt/wydajny-dell-optiplex-7080-micro-i5-10500t-16gb-512gb-wifi-w11pro-2d49057b-b54c-434d-89a2-375db627804c) | ~11 W ([STH](https://www.servethehome.com/dell-optiplex-7080-micro-review-the-evolution/3/))                                                                                                                  | Fastest in budget; room to grow to 32–64 GB; 2 M.2 slots     | Used, no warranty beyond seller's; 1 GbE only                |
| **Lenovo ThinkCentre M720q Tiny** (used, ex-lease) | i5-8400T 6C/6T, 16 GB DDR4 (max 32/64), 512 GB NVMe | [1,079 zł](https://allegro.pl/produkt/poleasingowy-micro-lenovo-m720q-tiny-i5-16gb-512gb-ssd-hdmi-win11-56269a69-f00c-47b8-a9c3-3e275982f670) | ~11–14 W ([idlewatt](https://idlewatt.vercel.app/models/lenovo-thinkcentre-m720q-tiny))                                                                                                                       | Cheapest; PCIe slot for a NIC; huge homelab community        | Older 8th-gen CPU; 1 GbE only unless you add a card          |
| **ASUS NUC 14 Essential** (new)                    | Intel N150 4C, 16 GB DDR5, 128 GB SSD               | [from 1,030 zł](https://www.ceneo.pl/179345752) (+ ~200–300 zł for a bigger SSD)                                                              | ~6–9 W ([Notebookcheck](https://www.notebookcheck.net/Asus-NUC-14-Essential-review-An-efficient-mini-PC-as-a-desktop-replacement-that-s-useful-for-everyday-use-and-at-the-office.943361.0.html))             | New with 3-year warranty; lowest power; Quick Sync for media | 4 slow cores; one SODIMM slot; small SSD                     |
| **Beelink EQ14** (new)                             | Intel N150 4C, 16 GB, 500 GB, 2× 2.5 GbE            | [2,367 zł](https://allegro.pl/produkt/mini-pc-beelink-eq14-intel-n150-16gb-ram-500gb-2x-lan-2-5gbit-3b4296a5-8ea8-4377-83ae-cfcc4fe46096)     | ~6–9 W ([Notebookcheck](https://www.notebookcheck.net/Beelink-EQ14-mini-PC-review-Ready-to-go-HTPC-for-under-200.939127.0.html), [jpk.io](https://jpk.io/home-lab/beelink-eq14-n150-mini-pc-homelab-review/)) | Dual 2.5 GbE; built-in PSU; popular for Proxmox              | **Over budget** at current prices; slower than both used i5s |

Ruled out: the Beelink SER5 (Ryzen 5 5500U) at [2,299 zł](https://allegro.pl/produkt/beelink-ser5-mini-pc-amd-ryzen-5-5500u-16gb-ram-480gb-ssd-windows-11-pro-d680abcb-954c-46a3-b769-8aac3f28df85) and the Geekom A5 (Ryzen 7 5825U) at [2,399 zł](https://www.ceneo.pl/;szukaj-mini+pc+ryzen+7+5825u) are over budget. The GMKtec G3S (N95, 16/512) at [1,569 zł](https://allegro.pl/produkt/komputer-mini-pc-gmktec-intel-n95-16-gb-ram-512-gb-ssd-windows-11-pro-024b67c9-c76d-4599-be00-b0ad1c211215) costs about as much as the Dell and is much slower.

### Running cost

At 10–15 W around the clock, a box uses about 90–130 kWh a year. At roughly 1.1 zł/kWh that is **about 100–145 zł a year**. The N150 saves perhaps 30–50 zł a year over the used i5s, which won't make up for the price difference.

### Suggested setup

- **Proxmox VE** as the hypervisor (free; ignore the subscription nag).
- **Home Assistant OS as a VM.** This keeps add-ons, backups and one-click updates, which the Docker "Container" install lacks. Give it 2 vCPU, 4 GB RAM and a 32 GB disk. Pass through a USB Zigbee or Thread dongle if you use one, ideally on a USB extension cable.
- **Web apps** in one Debian LXC or VM running Docker, with a reverse proxy such as Caddy, Traefik or Nginx Proxy Manager. Use a Cloudflare Tunnel or Tailscale for access from outside, so no ports are open on your router.
- **Backups:** Proxmox's built-in scheduled backups to a second drive or a NAS. HA's own backups work on top of that.
- 16 GB RAM is enough for HA plus 5–10 small web apps. Go to 32 GB if you add databases, media servers or more VMs.

### Buying used on Allegro

- Pick sellers with "Firma", a high rating and a warranty (ex-lease shops usually give 6–24 months).
- Check that the **power adapter is included**: Dell Micro needs a 65–90 W Dell barrel adapter, Lenovo Tiny a 65 W slim-tip one.
- You won't need the Windows licence. A listing without Windows may be cheaper.
- Swap in a fresh NVMe drive if the listing's SSD is an unbranded or "used" one.
