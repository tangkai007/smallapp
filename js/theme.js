'use strict';

// 两套皮肤只差调色板与背景参数，共用同一套绘制资源，切换不重载场景。
var THEMES = {
  wood: {
    id: 'wood',
    name: '暖木',
    bgTop: '#FBF0DC',
    bgBottom: '#F0DDBB',
    board: '#E6CFA8',
    boardEdge: '#C8A97C',
    grid: 'rgba(120,82,51,0.12)',
    slot: 'rgba(255,255,255,0.38)',
    slotEdge: 'rgba(139,94,60,0.25)',
    text: '#5B3A26',
    sub: '#8B6B52',
    accent: '#C97B4A',
    accentDark: '#A85E32',
    panel: '#FFF8EC',
    danger: '#C9524B',
    shadow: 'rgba(91,58,38,0.18)',
    blocks: ['#D98E5F', '#E3B96B', '#A9C08A', '#85B8BC', '#C79BB6', '#E6C96F'],
    edges: ['#B9744A', '#C49A4E', '#87A068', '#67999D', '#A47A94', '#C7A94F']
  },
  cream: {
    id: 'cream',
    name: '奶油',
    bgTop: '#FFF9F0',
    bgBottom: '#FDEBDD',
    board: '#F7DFD2',
    boardEdge: '#E7BCA8',
    grid: 'rgba(190,120,100,0.12)',
    slot: 'rgba(255,255,255,0.5)',
    slotEdge: 'rgba(200,130,110,0.25)',
    text: '#5A3B36',
    sub: '#97706A',
    accent: '#E38B72',
    accentDark: '#C96F58',
    panel: '#FFFCF7',
    danger: '#C9524B',
    shadow: 'rgba(120,80,70,0.16)',
    blocks: ['#F2A68E', '#F6C98F', '#B7D6A8', '#9BCBD1', '#D5A8C8', '#F1D98E'],
    edges: ['#D9876F', '#DBAE72', '#94B786', '#79ADB3', '#B486A8', '#D5B96F']
  }
};

function get(id) {
  return THEMES[id] || THEMES.wood;
}

module.exports = { THEMES: THEMES, get: get };
