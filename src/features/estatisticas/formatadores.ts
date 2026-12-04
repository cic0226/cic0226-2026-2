/**
 * Formatadores próprios e puros para estatísticas.
 * Não utilizam Intl e formatam valores estritamente de acordo com as convenções pt-BR:
 * - Moeda: R$ com separador de milhar em ponto (ex: R$ 1.500)
 * - Decimais: separador com vírgula (ex: 7,5)
 * - Percentuais: com sinal e símbolo % (ex: -12%, +5%, 0%)
 */

export function formatarNumero(valor: number): string {
  const inteiro = Math.round(valor);
  const sinal = inteiro < 0 ? '-' : '';
  const absStr = Math.abs(inteiro).toString();
  const formatado = absStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sinal}${formatado}`;
}

export function formatarMoeda(valor: number): string {
  return `R$ ${formatarNumero(valor)}`;
}

export function formatarDecimal(valor: number, casasDecimais: number = 1): string {
  const fixo = valor.toFixed(casasDecimais);
  const partes = fixo.split('.');
  const parteInteira = formatarNumero(Number(partes[0]));
  const parteDecimal = partes[1] ?? '0';
  return `${parteInteira},${parteDecimal}`;
}

export function formatarPercentual(valor: number, comSinal: boolean = true): string {
  const inteiro = Math.round(valor);
  const sinal = comSinal && inteiro > 0 ? '+' : '';
  return `${sinal}${inteiro}%`;
}

export function formatarMetrica(valor: number, unidade: string, casasDecimais: number = 0): string {
  if (unidade === 'R$') {
    return formatarMoeda(valor);
  }
  if (unidade === '%') {
    return formatarPercentual(valor, true);
  }
  if (unidade === 'nota' || casasDecimais > 0) {
    const dec = formatarDecimal(valor, casasDecimais > 0 ? casasDecimais : 1);
    return unidade && unidade !== 'nota' ? `${dec} ${unidade}` : dec;
  }
  const num = formatarNumero(valor);
  return unidade ? `${num} ${unidade}` : num;
}
