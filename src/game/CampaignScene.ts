import Phaser from 'phaser';
import { newCampaign } from '../campaign/data';
import { loadCampaign, saveCampaign } from '../campaign/save';
import { techLimits } from '../campaign/tech';
import { applyBattle, engagementSetup, findRoute, fleetsIn } from '../campaign/turn';
import type { CampaignState, Engagement, NationId } from '../campaign/types';
import type { BattleResult } from '../sim/scenario';
import { CampaignUi } from '../ui/campaignUi';

const MAP_W = 1000;
const MAP_H = 700;
const ZONE_R = 34;

/** Strategic map and campaign turn loop. Also hosts the main menu. */
export class CampaignScene extends Phaser.Scene {
  state: CampaignState | null = null;
  ui!: CampaignUi;
  selectedFleet: string | null = null;
  selectedZone: string | null = null;
  private gfx!: Phaser.GameObjects.Graphics;
  private labels: Phaser.GameObjects.Text[] = [];
  private incoming: BattleResult | null = null;

  constructor() {
    super('campaign');
  }

  init(data?: { battleResult?: BattleResult }): void {
    this.incoming = data?.battleResult ?? null;
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x0b2238);
    this.gfx = this.add.graphics();
    this.labels = [];
    this.ui = new CampaignUi(this);
    const onResize = () => this.fitCamera();
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => {
      this.scale.off('resize', onResize);
      this.ui.destroy();
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointer(p));

    // returning from a fought battle
    const active = this.registry.get('engagement') as Engagement | undefined;
    if (this.incoming && active) {
      this.state = this.registry.get('campaign') as CampaignState;
      this.registry.remove('engagement');
      this.state.pending = this.state.pending.filter((e) => e.id !== active.id);
      const summary = applyBattle(this.state, active, this.state.player, this.incoming);
      saveCampaign(this.state);
      this.start();
      this.ui.showBattleReport(summary);
      return;
    }
    this.state = (this.registry.get('campaign') as CampaignState | undefined) ?? null;
    if (this.state) this.start();
    else this.ui.showMenu();
  }

  // --- game flow ------------------------------------------------------------

  newGame(): void {
    this.state = newCampaign();
    saveCampaign(this.state);
    this.start();
    this.ui.showWelcome();
  }

  continueGame(): void {
    this.state = loadCampaign();
    if (this.state) this.start();
  }

  quickBattle(): void {
    this.scene.start('battle', { returnTo: 'campaign' });
  }

  /** The designer, capped by our research when a campaign is running. */
  openDesigner(): void {
    const s = this.state;
    if (s) saveCampaign(s);
    const limits = s ? techLimits(s.nations[s.player], s.year) : undefined;
    this.scene.start('designer', { returnTo: 'campaign', limits });
  }

  private start(): void {
    this.registry.set('campaign', this.state);
    this.fitCamera();
    this.ui.render();
    this.redraw();
  }

  fight(e: Engagement): void {
    const s = this.state!;
    this.registry.set('engagement', e);
    this.registry.set('campaign', s);
    saveCampaign(s);
    this.scene.start('battle', { setup: engagementSetup(s, e, s.player), returnTo: 'campaign', seed: s.seed + s.nextId });
  }

  changed(): void {
    if (this.state) saveCampaign(this.state);
    this.ui.render();
    this.redraw();
  }

  // --- map ------------------------------------------------------------------

  private fitCamera(): void {
    const cam = this.cameras.main;
    const left = 370; // DOM side panel
    const top = 44; // top bar
    const bottom = 150; // log strip
    const w = Math.max(200, this.scale.width - left - 10);
    const h = Math.max(200, this.scale.height - top - bottom);
    cam.setViewport(left, top, w, h);
    cam.setZoom(Math.min(w / (MAP_W + 60), h / (MAP_H + 90)));
    cam.centerOn(MAP_W / 2, MAP_H / 2 + 15);
  }

  private onPointer(p: Phaser.Input.Pointer): void {
    if (!this.state || (p.event.target as HTMLElement | null)?.tagName !== 'CANVAS') return;
    const w = this.cameras.main.getWorldPoint(p.x, p.y);
    const z = this.state.zones.find((zz) => Math.hypot(zz.x - w.x, zz.y - w.y) < ZONE_R + 6);
    if (!z) {
      this.selectedZone = null;
      this.changed();
      return;
    }
    const f = this.state.fleets.find((x) => x.id === this.selectedFleet);
    if (f && f.nation === this.state.player && (p.rightButtonDown() || this.ui.ordersMode)) {
      f.route = findRoute(this.state, f.zone, z.id);
      this.ui.ordersMode = false;
    } else {
      this.selectedZone = z.id;
      const mine = fleetsIn(this.state, z.id, this.state.player);
      if (mine.length) this.selectedFleet = mine[0].id;
    }
    this.changed();
  }

  redraw(): void {
    const s = this.state;
    const g = this.gfx;
    g.clear();
    for (const l of this.labels) l.destroy();
    this.labels = [];
    if (!s) return;
    const col = (n: NationId | null) => (n ? s.nations[n].colour : 0x5d7488);

    g.lineStyle(3, 0x24496b, 1);
    for (const z of s.zones) {
      for (const l of z.links) {
        const o = s.zones.find((x) => x.id === l)!;
        if (o.id > z.id) g.lineBetween(z.x, z.y, o.x, o.y);
      }
    }
    // planned routes
    for (const f of s.fleets) {
      if (!f.route.length || f.nation !== s.player) continue;
      let from = s.zones.find((z) => z.id === f.zone)!;
      g.lineStyle(4, 0x9be89b, f.id === this.selectedFleet ? 1 : 0.5);
      for (const step of f.route) {
        const to = s.zones.find((z) => z.id === step)!;
        g.lineBetween(from.x, from.y, to.x, to.y);
        from = to;
      }
      g.fillStyle(0x9be89b, 1).fillCircle(from.x, from.y, 6);
    }
    for (const z of s.zones) {
      const c = col(z.controller);
      g.fillStyle(0x0f2f4c, 1).fillCircle(z.x, z.y, ZONE_R);
      g.lineStyle(z.id === this.selectedZone ? 5 : 3, z.id === this.selectedZone ? 0xffe066 : c, 1).strokeCircle(z.x, z.y, ZONE_R);
      if (z.port) {
        g.fillStyle(col(z.port), 1).fillRect(z.x - 8, z.y - ZONE_R - 14, 16, 10);
      }
      const label = this.add
        .text(z.x, z.y + ZONE_R + 4, `${z.name}\n${z.trade.toFixed(1)} M`, { fontSize: '13px', fontFamily: 'system-ui, sans-serif', color: '#cfe0ee', align: 'center' })
        .setOrigin(0.5, 0);
      this.labels.push(label);
      // fleets
      const here = s.fleets.filter((f) => f.zone === z.id && f.ships.length);
      here.forEach((f, i) => {
        const fx = z.x + (i - (here.length - 1) / 2) * 22;
        const fy = z.y + 4;
        g.fillStyle(col(f.nation), 1).fillTriangle(fx - 10, fy + 6, fx + 10, fy + 6, fx, fy - 10);
        if (f.id === this.selectedFleet) g.lineStyle(2, 0xffe066, 1).strokeCircle(fx, fy, 14);
        const t = this.add.text(fx, fy + 6, String(f.ships.length), { fontSize: '11px', fontFamily: 'system-ui, sans-serif', color: '#08131d', fontStyle: 'bold' }).setOrigin(0.5, 1);
        this.labels.push(t);
      });
    }
  }
}
