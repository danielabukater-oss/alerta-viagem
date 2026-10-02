export const REGIONS: Record<string, { label: string; codes: string[] }> = {
  EUROPA: { label: "Europa", codes: ["LIS", "OPO", "MAD", "BCN", "PAR", "ROM", "MIL", "VCE", "LON", "DUB", "AMS", "BRU", "FRA", "MUC", "BER", "ZRH", "VIE", "PRG", "BUD", "ATH"] },
  EUA: { label: "Estados Unidos", codes: ["MIA", "FLL", "ORL", "NYC", "BOS", "WAS", "ATL", "CHI", "DFW", "HOU", "LAS", "LAX", "SFO"] },
  MEXICO: { label: "México", codes: ["MEX", "CUN", "GDL", "SJD"] },
  CANADA: { label: "Canadá", codes: ["YTO", "YMQ", "YVR"] },
  CARIBE: { label: "Caribe", codes: ["PUJ", "SDQ", "HAV", "AUA", "CUR", "MBJ", "NAS", "SJU"] },
  AMERICA_DO_SUL: { label: "América do Sul", codes: ["BUE", "SCL", "LIM", "BOG", "MDE", "CTG", "MVD", "ASU", "UIO"] },
  ASIA: { label: "Ásia", codes: ["TYO", "SEL", "BKK", "SIN", "HKG", "KUL", "BJS", "SHA"] },
  ORIENTE_MEDIO: { label: "Oriente Médio", codes: ["DXB", "DOH", "IST", "TLV", "CAI"] },
  BRASIL: { label: "Brasil", codes: ["SAO", "RIO", "BSB", "SSA", "REC", "FOR", "NAT", "MCZ", "FLN", "POA", "BEL", "MAO"] },
};

export const regionLabel = (key: string) => REGIONS[key]?.label ?? key;
