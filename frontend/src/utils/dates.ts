// Keep calendar dates independent of daylight-saving and UTC offsets.
export function localDate(value = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return [value.getFullYear(), pad(value.getMonth() + 1), pad(value.getDate())].join('-')
}

export function dayNumber(arrival: string, event: string) {
  return 1 + (Date.parse(event) - Date.parse(arrival)) / 86_400_000
}
