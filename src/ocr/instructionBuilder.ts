export function buildStepInstruction(
  verb: string,
  ocrText?: string,
  stepNumber?: number,
): { title: string; description: string } {
  if (ocrText) {
    return {
      title: `${verb} «${ocrText}»`,
      description: `${verb} «${ocrText}» para continuar con el proceso.`,
    };
  }
  const nLabel = stepNumber ? ` (Paso ${stepNumber})` : '';
  return {
    title: `${verb} el elemento señalado`,
    description: `${verb} el elemento indicado en la captura${nLabel}.`,
  };
}
