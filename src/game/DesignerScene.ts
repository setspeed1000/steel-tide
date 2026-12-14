import Phaser from 'phaser';
import { computeStats, getHull, starterBlueprint, type Blueprint, type DesignLimits } from '../design/blueprint';
import { testBattleSetup, type BattleResult } from '../sim/scenario';
import type { ShipDesign } from '../sim/types';
import { DesignerPanel, type DesignerHost } from '../ui/designerPanel';
import type { BattleSceneData } from './BattleScene';

/** Scene data accepted by DesignerScene. All optional. */
export interface DesignerSceneData {
  /** Design to open for editing. */
  blueprint?: Blueprint;
  /** Research caps (campaign). Everything unlocked when absent. */
  limits?: DesignLimits;
  /** Cost cap in millions; defaults to the hull's own budget. */
  budget?: number;
  /** Scene to go back to with "Done". It receives nothing; saved designs are in storage. */
  returnTo?: string;
  /** Set by BattleScene when a test battle ends. */
  battleResult?: BattleResult;
}

const CURRENT_KEY = 'designer.current';
const CONTEXT_KEY = 'designer.context';

export class DesignerScene extends Phaser.Scene implements DesignerHost {
  blueprint!: Blueprint;
  limits?: DesignLimits;
  budget?: number;
  returnTo?: string;
  private result?: BattleResult;
  private panel?: DesignerPanel;
  private gfx!: Phaser.GameObjects.Graphics;
  private labels: Phaser.GameObjects.Text[] = [];

  constructor() {
    super('designer');
  }

  init(data?: DesignerSceneData): void {
    // Coming back from a test battle keeps the design and campaign context we had before.
    const ctx = (this.registry.get(CONTEXT_KEY) as DesignerSceneData | undefined) ?? {};
    const fromBattle = !!data?.battleResult;
    const src = fromBattle ? ctx : (data ?? {});
    this.limits = src.limits;
    this.budget = src.budget;
    this.returnTo = src.returnTo;
    this.result = data?.battleResult;
    const kept = this.registry.get(CURRENT_KEY) as Blueprint | undefined;
    this.blueprint = structuredClone(data?.blueprint ?? kept ?? starterBlueprint(this.limits?.hulls[0] ?? 'battleship'));
    if (!fromBattle) this.registry.set(CONTEXT_KEY, { limits: this.limits, budget: this.budget, returnTo: this.returnTo });
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x0b2236);
    this.gfx = this.add.graphics();
    this.panel = new DesignerPanel(this, this.result);
    const onResize = () => this.draw();
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => {
      this.panel?.destroy();
      this.panel = undefined;
      this.scale.off('resize', onResize);
    });
    this.draw();
  }

  onChange(): void {
    this.registry.set(CURRENT_KEY, structuredClone(this.blueprint));
    this.draw();
  }

  launch(design: ShipDesign, opponentId: string): void {
    this.registry.set(CURRENT_KEY, structuredClone(this.blueprint));
    const data: BattleSceneData = { setup: testBattleSetup(design, opponentId), returnTo: 'designer' };
    this.scene.start('battle', data);
  }

  leave(): void {
    if (this.returnTo) this.scene.start(this.returnTo);
  }

  /** Top-down plan of the design between the two panels. */
  private draw(): void {
    const g = this.gfx;
    g.clear();
    this.labels.forEach((l) => l.destroy());
    this.labels = [];
    const bp = this.blueprint;
    const h = getHull(bp.hullId);
    const st = computeStats(bp, this.limits);
    const left = 380;
    const right = 400;
    const w = Math.max(200, this.scale.width - left - right);
    const cx = left + w / 2;
    const cy = this.scale.height * 0.45;
    const scale = Math.min((w * 0.9) / 230, 3.2); // px per metre, sized so the longest hull fits
    const len = h.lengthM * scale;
    const beam = h.beamM * scale * 1.6;

    const pts = [
      [len / 2, 0],
      [len * 0.32, -beam / 2],
      [-len * 0.42, -beam / 2],
      [-len / 2, -beam * 0.3],
      [-len / 2, beam * 0.3],
      [-len * 0.42, beam / 2],
      [len * 0.32, beam / 2],
    ].map(([x, y]) => new Phaser.Math.Vector2(cx + x, cy + y));
    g.fillStyle(0x7fd1ff, 1).fillPoints(pts, true);

    // armour belt: thicker, warmer line for heavier belts
    const beltW = 1 + (bp.armour.belt / 350) * 6;
    const citadel = len * h.citadelFraction;
    g.lineStyle(beltW, 0xe0b84a, bp.armour.belt > 0 ? 1 : 0.15);
    g.lineBetween(cx - citadel / 2, cy - beam / 2, cx + citadel / 2, cy - beam / 2);
    g.lineBetween(cx - citadel / 2, cy + beam / 2, cx + citadel / 2, cy + beam / 2);
    // deck over the citadel
    g.fillStyle(0x3c6385, 0.25 + Math.min(0.6, bp.armour.deck / 150)).fillRect(cx - citadel / 2, cy - beam / 2 + beltW, citadel, beam - 2 * beltW);
    // funnels
    g.fillStyle(0x1d2733, 1);
    const funnels = st.speedKn > 28 ? 3 : 2;
    for (let i = 0; i < funnels; i++) g.fillEllipse(cx + (i - (funnels - 1) / 2) * beam * 0.7 - len * 0.04, cy, beam * 0.3, beam * 0.45);

    const ps = h.slots.map((s) => s.position).sort((a, b) => a - b);
    const gaps = ps.slice(1).map((p, i) => p - ps[i]);
    const maxR = Math.min(beam * 0.34, Math.min(...gaps) * len * 0.42);
    h.slots.forEach((s, i) => {
      const x = cx + s.position * len;
      const gun = bp.slots[i];
      const style = { fontSize: '12px', color: '#c9d8e6', align: 'center' };
      if (!gun) {
        g.lineStyle(1.5, 0x4f7899, 1).strokeCircle(x, cy, maxR * 0.7);
        this.labels.push(this.add.text(x, cy - beam / 2 - 22, `${s.label}\nempty`, { ...style, color: '#4f7899' }).setOrigin(0.5, 1));
        return;
      }
      const r = maxR * (0.55 + 0.45 * (gun.calibreMm / 406));
      const armourCol = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(0x5a6b7a),
        Phaser.Display.Color.ValueToColor(0xe0b84a),
        100,
        Math.min(100, (bp.armour.turret / 400) * 100),
      );
      g.fillStyle(0x1d2733, 1).fillCircle(x, cy, r);
      g.lineStyle(2, Phaser.Display.Color.GetColor(armourCol.r, armourCol.g, armourCol.b), 1).strokeCircle(x, cy, r);
      // barrels point toward the nearer end
      const dir = s.position >= 0 ? 1 : -1;
      g.lineStyle(Math.max(1.5, gun.calibreMm / 90), 0x1d2733, 1);
      for (let b = 0; b < gun.barrels; b++) {
        const off = (b - (gun.barrels - 1) / 2) * r * 0.45;
        g.lineBetween(x, cy + off, x + dir * r * 2.1, cy + off);
      }
      this.labels.push(this.add.text(x, cy - beam / 2 - 22, `${s.label}\n${gun.barrels}×${gun.calibreMm} mm`, style).setOrigin(0.5, 1));
    });

    this.labels.push(
      this.add
        .text(cx, cy + beam / 2 + 30, `${h.lengthM} m · ${h.displacement.toLocaleString('en-CA')} t · belt ${bp.armour.belt} mm (gold line) · deck ${bp.armour.deck} mm`, {
          fontSize: '13px',
          color: '#8aa6bf',
        })
        .setOrigin(0.5, 0),
    );
  }
}
