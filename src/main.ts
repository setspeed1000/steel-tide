import Phaser from 'phaser';
import { BattleScene } from './game/BattleScene';
import { CampaignScene } from './game/CampaignScene';
import './style.css';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#0d2b45',
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  scene: [CampaignScene, BattleScene],
});
