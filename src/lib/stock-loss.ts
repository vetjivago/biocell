// Baixa por perda: palheta que estourou/quebrou (ou insumo danificado), sempre com foto.
// Fica no estoque como movimentação do tipo LOSS, para a matriz conferir e repor.
export const LOSS_TYPE = "LOSS";

// Motivos para palheta (célula): foto obrigatória.
export const LOSS_CAUSES = [
  "Palheta estourou",
  "Palheta quebrada / trincada",
  "Danificado no transporte",
  "Outro",
] as const;

// Motivos para meio/soro/material (insumo): foto opcional, sem causas de palheta.
export const LOSS_CAUSES_INSUMO = [
  "Danificado no transporte",
  "Outro",
] as const;

// Só as palhetas (células) exigem foto na baixa por perda.
export const LOSS_PHOTO_CATEGORY = "CELULAS";

export const MAX_LOSS_PHOTOS = 3;
