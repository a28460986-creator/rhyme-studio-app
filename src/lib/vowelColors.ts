/**
 * Studio-tuned color palette mapping all 15 ARPAbet vowel families to crisp,
 * high-contrast hues that paint entire lines by sound (inspired by multisyllabic
 * phonetic painting, calibrated for a dark songwriting studio).
 */
export interface VowelTone {
  label: string;
  bgStrong: string;
  bgSoft: string;
  border: string;
  text: string;
  dot: string;
}

export const VOWEL_TONES: Record<string, VowelTone> = {
  AA: { label: 'ah', bgStrong: '#b84a39', bgSoft: 'rgba(184, 74, 57, 0.28)', border: 'rgba(232, 121, 104, 0.55)', text: '#fde8e4', dot: '#e87968' },
  AE: { label: 'a',  bgStrong: '#c96f24', bgSoft: 'rgba(201, 111, 36, 0.30)', border: 'rgba(240, 158, 86, 0.55)', text: '#fff0e0', dot: '#f09e56' },
  AH: { label: 'uh', bgStrong: '#33536b', bgSoft: 'rgba(51, 83, 107, 0.36)', border: 'rgba(105, 148, 180, 0.45)', text: '#dceaf5', dot: '#7ca8c9' },
  AO: { label: 'aw', bgStrong: '#9c4e6b', bgSoft: 'rgba(156, 78, 107, 0.30)', border: 'rgba(219, 128, 160, 0.50)', text: '#fce9f0', dot: '#db80a0' },
  AW: { label: 'ow', bgStrong: '#b5563c', bgSoft: 'rgba(181, 86, 60, 0.30)', border: 'rgba(235, 134, 106, 0.55)', text: '#feebe6', dot: '#eb866a' },
  AY: { label: 'eye', bgStrong: '#2c7e8c', bgSoft: 'rgba(44, 126, 140, 0.32)', border: 'rgba(92, 196, 212, 0.55)', text: '#e0f8fc', dot: '#5cc4d4' },
  EH: { label: 'eh', bgStrong: '#a67b26', bgSoft: 'rgba(166, 123, 38, 0.30)', border: 'rgba(227, 182, 86, 0.55)', text: '#fcf4de', dot: '#e3b656' },
  ER: { label: 'er', bgStrong: '#324285', bgSoft: 'rgba(50, 66, 133, 0.34)', border: 'rgba(116, 138, 224, 0.50)', text: '#e4e9ff', dot: '#7e93e6' },
  EY: { label: 'ay', bgStrong: '#4f8f34', bgSoft: 'rgba(79, 143, 52, 0.32)', border: 'rgba(130, 207, 94, 0.55)', text: '#e9f9e1', dot: '#82cf5e' },
  IH: { label: 'ih', bgStrong: '#3c6e78', bgSoft: 'rgba(60, 110, 120, 0.30)', border: 'rgba(109, 179, 191, 0.45)', text: '#e1f2f5', dot: '#6db3bf' },
  IY: { label: 'ee', bgStrong: '#2980b9', bgSoft: 'rgba(41, 128, 185, 0.32)', border: 'rgba(106, 180, 245, 0.55)', text: '#e3f2fd', dot: '#6ab4f5' },
  OW: { label: 'oh', bgStrong: '#6f4a9e', bgSoft: 'rgba(111, 74, 158, 0.32)', border: 'rgba(176, 138, 232, 0.55)', text: '#f1eafe', dot: '#b08ae8' },
  OY: { label: 'oy', bgStrong: '#8c5394', bgSoft: 'rgba(140, 83, 148, 0.32)', border: 'rgba(204, 135, 214, 0.55)', text: '#f9e9fc', dot: '#cc87d6' },
  UH: { label: 'oo', bgStrong: '#4e5d6c', bgSoft: 'rgba(78, 93, 108, 0.34)', border: 'rgba(140, 160, 180, 0.45)', text: '#e8edf2', dot: '#9bb0c4' },
  UW: { label: 'u',  bgStrong: '#2e6f9e', bgSoft: 'rgba(46, 111, 158, 0.34)', border: 'rgba(98, 174, 232, 0.55)', text: '#e2f2ff', dot: '#62aee8' },
  UNKNOWN: { label: '?', bgStrong: '#2b3440', bgSoft: 'rgba(43, 52, 64, 0.40)', border: 'rgba(100, 117, 135, 0.40)', text: '#a3b3c4', dot: '#647587' },
};

export function getVowelTone(vowelBase: string): VowelTone {
  return VOWEL_TONES[vowelBase] ?? VOWEL_TONES.UNKNOWN;
}
