import Phaser from 'phaser';
import { BattleScene } from './game/BattleScene';
import { CampaignScene } from './game/CampaignScene';
import { DesignerScene } from './game/DesignerScene';
import './style.css';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#0d2b45',
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  // the first scene starts automatically: the campaign scene shows the main menu
  scene: [CampaignScene, DesignerScene, BattleScene],
});
