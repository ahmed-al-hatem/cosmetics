/** عرض عنوان محفوظ بسطرين (نقي — الحساب والـ checkout). القيم تركية ← `dir="auto"` بالعرض */
export type AddressLike = {
  neighborhood: string;
  street: string;
  buildingNo: string;
  apartmentNo: string | null;
  districtName: string;
  provinceLabel: string;
};

/** «Akşemsettin Mah., Fevzipaşa Cad. No: 45/3» و «Fatih — إسطنبول — İstanbul» */
export function addressLines(a: AddressLike): [string, string] {
  const number = a.apartmentNo ? `${a.buildingNo}/${a.apartmentNo}` : a.buildingNo;
  return [`${a.neighborhood}, ${a.street} No: ${number}`, `${a.districtName} — ${a.provinceLabel}`];
}
