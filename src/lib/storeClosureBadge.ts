import type mapboxgl from 'mapbox-gl';

export const STORE_CLOSURE_BADGE_IMAGE_ID = 'store-closure-badge';
export const STORE_BLOCKED_BADGE_IMAGE_ID = 'store-blocked-badge';

const TEXTURE_SIZE = 64;

/**
 * Desenha um badge vetorial simples para evitar dependência de emoji/fonte do
 * dispositivo. O cinza mantém o aviso legível sem competir com os destaques do mapa.
 */
function createStoreClosureBadgeImage(): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D indisponivel para criar o badge de loja encerrada.');

  context.clearRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  context.beginPath();
  context.arc(32, 32, 29, 0, Math.PI * 2);
  context.fillStyle = '#64748b';
  context.fill();
  context.lineWidth = 5;
  context.strokeStyle = '#f8fafc';
  context.stroke();

  // Cranio solido e arredondado para continuar reconhecivel em zoom baixo.
  context.beginPath();
  context.moveTo(19, 31);
  context.bezierCurveTo(19, 21, 24, 16, 32, 16);
  context.bezierCurveTo(40, 16, 45, 21, 45, 31);
  context.bezierCurveTo(45, 38, 41, 41, 38, 43);
  context.lineTo(38, 49);
  context.lineTo(34, 49);
  context.lineTo(32, 46);
  context.lineTo(30, 49);
  context.lineTo(26, 49);
  context.lineTo(26, 43);
  context.bezierCurveTo(23, 41, 19, 38, 19, 31);
  context.closePath();
  context.fillStyle = '#f8fafc';
  context.fill();

  context.fillStyle = '#475569';
  context.beginPath();
  context.arc(27, 31, 4, 0, Math.PI * 2);
  context.arc(37, 31, 4, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.moveTo(32, 35);
  context.lineTo(28.5, 40);
  context.lineTo(35.5, 40);
  context.closePath();
  context.fill();

  return context.getImageData(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
}

function createStoreBlockedBadgeImage(): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D indisponivel para criar o badge de loja bloqueada.');

  context.clearRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  context.beginPath();
  context.arc(32, 32, 29, 0, Math.PI * 2);
  context.fillStyle = '#64748b';
  context.fill();
  context.lineWidth = 5;
  context.strokeStyle = '#f8fafc';
  context.stroke();

  context.beginPath();
  context.arc(32, 29, 10, Math.PI, 0);
  context.lineWidth = 5;
  context.lineCap = 'round';
  context.strokeStyle = '#f8fafc';
  context.stroke();

  context.beginPath();
  context.moveTo(20, 29);
  context.quadraticCurveTo(20, 26, 23, 26);
  context.lineTo(41, 26);
  context.quadraticCurveTo(44, 26, 44, 29);
  context.lineTo(44, 46);
  context.quadraticCurveTo(44, 49, 41, 49);
  context.lineTo(23, 49);
  context.quadraticCurveTo(20, 49, 20, 46);
  context.closePath();
  context.fillStyle = '#f8fafc';
  context.fill();

  context.beginPath();
  context.arc(32, 37, 3.5, 0, Math.PI * 2);
  context.fillStyle = '#475569';
  context.fill();
  context.fillRect(30, 38, 4, 6);

  return context.getImageData(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
}

export function loadStoreClosureBadgeImage(map: mapboxgl.Map): boolean {
  try {
    if (map.hasImage(STORE_CLOSURE_BADGE_IMAGE_ID)) {
      map.removeImage(STORE_CLOSURE_BADGE_IMAGE_ID);
    }
    map.addImage(STORE_CLOSURE_BADGE_IMAGE_ID, createStoreClosureBadgeImage(), {
      pixelRatio: 1,
    });
    return true;
  } catch (error) {
    console.warn('Badge de loja encerrada nao carregado; o marker padrao sera mantido:', error);
    return false;
  }
}

export function loadStoreBlockedBadgeImage(map: mapboxgl.Map): boolean {
  try {
    if (map.hasImage(STORE_BLOCKED_BADGE_IMAGE_ID)) {
      map.removeImage(STORE_BLOCKED_BADGE_IMAGE_ID);
    }
    map.addImage(STORE_BLOCKED_BADGE_IMAGE_ID, createStoreBlockedBadgeImage(), {
      pixelRatio: 1,
    });
    return true;
  } catch (error) {
    console.warn('Badge de loja bloqueada nao carregado; o marker padrao sera mantido:', error);
    return false;
  }
}

export const STORE_CLOSURE_BADGE_FILTER: mapboxgl.FilterSpecification = [
  '==',
  ['get', 'store_closed'],
  '1',
];

/** Encerramento tem prioridade: o cadeado nunca disputa espaco com a caveira. */
export const STORE_BLOCKED_BADGE_FILTER: mapboxgl.FilterSpecification = [
  'all',
  ['==', ['get', 'store_blocked'], '1'],
  ['!=', ['get', 'store_closed'], '1'],
];

/** Um pouco maior que a bolinha da loja, mas menor que os markers de gestao. */
export const STORE_CLOSURE_BADGE_ICON_SIZE: mapboxgl.ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  3,
  8 / TEXTURE_SIZE,
  6,
  10 / TEXTURE_SIZE,
  10,
  14 / TEXTURE_SIZE,
  14,
  18 / TEXTURE_SIZE,
];
