import { useQuery } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { api } from '@/api/client'
import { unwrap } from '@/api/request'
import { Feedback } from '@/components/Feedback'
import type { Draft } from './validation'

type Location = Pick<Draft, 'countryCode' | 'provinceCode' | 'cityCode'>

function useRegions(parentCode: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ['regions', parentCode],
    queryFn: ({ signal }) =>
      unwrap(api.POST('/api/v1/region/list', { body: { parentCode }, signal })),
    enabled,
    retry: false,
    staleTime: Infinity,
    networkMode: 'always',
  })
}

function RegionSelect({
  label,
  value,
  query,
  change,
}: {
  label: string
  value: string
  query: ReturnType<typeof useRegions>
  change: (value: string) => void
}) {
  const list = query.data?.items ?? []
  const selection = list.find((item) => item.code === value)
  return (
    <div className="profile-select" data-long={(selection?.name.length ?? 0) > 4 || undefined}>
      <select
        className="field"
        aria-label={label}
        value={value}
        disabled={!query.data}
        title={selection?.name}
        onChange={(e) => change(e.target.value)}
      >
        <option value="">{label}</option>
        {value && !selection && (
          <option value={value} disabled>
            {query.isPending ? '加载中…' : '请重新选择'}
          </option>
        )}
        {list.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
      <ChevronDown size={17} aria-hidden />
    </div>
  )
}

export function RegionPicker({
  value,
  change,
}: {
  value: Location
  change: (location: Location) => void
}) {
  const { countryCode, provinceCode, cityCode } = value
  const countries = useRegions(null, true)
  const showProvinces = !!countries.data?.items.find((item) => item.code === countryCode)
    ?.hasChildren
  const provinces = useRegions(countryCode, showProvinces)
  const showCities =
    showProvinces && !!provinces.data?.items.find((item) => item.code === provinceCode)?.hasChildren
  const cities = useRegions(provinceCode, showCities)
  const queries = [
    countries,
    ...(showProvinces ? [provinces] : []),
    ...(showCities ? [cities] : []),
  ]
  const failed = queries.find((q) => q.isError)
  const countryChanged = (countryCode: string) =>
    change({ countryCode, provinceCode: '', cityCode: '' })
  return (
    <div role="group" aria-labelledby="region-label">
      <div className="profile-label">
        <strong id="region-label">所在地区</strong>
        {countryCode && (
          <button
            type="button"
            className="link"
            aria-label="清空所在地区"
            onClick={() => countryChanged('')}
          >
            清空
          </button>
        )}
      </div>
      <div className="region-choices">
        <RegionSelect
          label="国家或地区"
          value={countryCode}
          query={countries}
          change={countryChanged}
        />
        {showProvinces && (
          <RegionSelect
            label="省份"
            value={provinceCode}
            query={provinces}
            change={(provinceCode) => change({ countryCode, provinceCode, cityCode: '' })}
          />
        )}
        {showCities && (
          <RegionSelect
            label="城市"
            value={cityCode}
            query={cities}
            change={(cityCode) => change({ countryCode, provinceCode, cityCode })}
          />
        )}
      </div>
      {failed?.error ? (
        <Feedback error={failed.error} retry={() => void failed.refetch()} />
      ) : (
        queries.some((q) => q.isPending) && <small role="status">正在读取地区…</small>
      )}
    </div>
  )
}
