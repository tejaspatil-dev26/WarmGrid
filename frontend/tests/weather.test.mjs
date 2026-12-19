// Run with a recent Node 22 or 24 release.
import assert from 'node:assert/strict'
import test from 'node:test'
import { parseForecast, forecastUrl, getWeather, searchIndianCities } from '../src/services/openMeteo.ts'

function sample(now='2026-12-18T10:00') {
  const time=Array.from({length:48},(_,i)=>'2026-12-'+(18+Math.floor(i/24))+'T'+String(i%24).padStart(2,'0')+':00')
  return {utc_offset_seconds:19800,current_units:{temperature_2m:'°C',apparent_temperature:'°C'},
    current:{time:now,temperature_2m:12,apparent_temperature:10,weather_code:45},
    hourly_units:{apparent_temperature:'°C'},hourly:{time,apparent_temperature:time.map(()=>12)}}
}
function parse(data) {return parseForecast(data,Date.parse(data.current.time+':00+05:30'))}
test('IST night crosses midnight and ignores unrelated daytime lows',()=>{
  const data=sample()
  data.hourly.apparent_temperature[16]=-9
  data.hourly.apparent_temperature[29]=3
  const report=parse(data)
  assert.equal(report.start,'2026-12-18T18:00')
  assert.equal(report.end,'2026-12-19T06:00')
  assert.equal(report.overnightFeelsLikeC,3)
  assert.equal(report.conditions,'Fog')
})
test('after midnight only the remaining hours count',()=>{
  const data=sample('2026-12-18T02:45')
  data.hourly.apparent_temperature[2]=-13
  data.hourly.apparent_temperature[5]=7
  data.hourly.apparent_temperature[7]=0
  const report=parse(data)
  assert.equal(report.start,'2026-12-18T03:00')
  assert.equal(report.end,'2026-12-18T06:00')
  assert.equal(report.overnightFeelsLikeC,7)
})
test('missing forecast does not imply low risk',()=>{
  const data=sample()
  data.hourly.apparent_temperature[25]=null
  assert.equal(parse(data).overnightFeelsLikeC,null)
  delete data.hourly
  assert.equal(parse(data).overnightFeelsLikeC,null)
})
test('temperatures below zero and above 20 are retained',()=>{
  const data=sample()
  data.hourly.apparent_temperature.fill(-5)
  assert.equal(parse(data).overnightFeelsLikeC,-5)
  data.hourly.apparent_temperature.fill(24)
  assert.equal(parse(data).overnightFeelsLikeC,24)
})
test('reject old, invalid or incomplete conditions',()=>{
  const data=sample()
  assert.throws(()=>parseForecast(data,Date.parse('2026-12-18T11:01:00+05:30')),/recent/)
  assert.throws(()=>parseForecast({...data,utc_offset_seconds:0}),/format/)
  data.current.temperature_2m=null
  assert.throws(()=>parse(data),/incomplete/)
})
test('validate and round coordinates before sending',()=>{
  assert.throws(()=>forecastUrl({lat:91,lng:78}))
  assert.throws(()=>forecastUrl({lat:null,lng:77}))
  const url=forecastUrl({lat:18.51957,lng:73.85535,name:'Secret'})
  assert.match(url,/latitude=18.52&longitude=73.86/)
  assert.ok(!url.includes('Secret'))
})
test('city search filters countries and avoids sending street numbers', async t=>{
  const stub=t.mock.method(globalThis,'fetch',async ()=>Response.json({results:[
    {country_code:'IN',name:'Pune',latitude:18,longitude:74},
    {country_code:'US',name:'Pune',latitude:46,longitude:-70}
  ]}))
  await assert.rejects(searchIndianCities('102 Main Street'))
  assert.equal(stub.mock.callCount(),0)
  assert.equal((await searchIndianCities('Pune')).length,1)
  assert.match(stub.mock.calls[0].arguments[0],/countryCode=IN/)
})
test('provider rate limit and outage do not generate fake values',async t=>{
  const stub=t.mock.method(globalThis,'fetch',async ()=>new Response('{}',{status:429}))
  await assert.rejects(getWeather({lat:19,lng:73}),/Too many/)
  stub.mock.mockImplementation(async ()=>new Response('',{status:503}))
  await assert.rejects(getWeather({lat:19,lng:73}),/unavailable/)
})

import {getShelterForecasts} from '../src/services/openMeteo.ts'
test('preserve shelter identity, share requests and isolate a bad location',async t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-18T10:00:00+05:30'))
  const stub=t.mock.method(globalThis,'fetch',async ()=>Response.json(sample()))
  const points=[{id:'A',lat:28.651,lng:77.231},{id:'B',lat:28.652,lng:77.232},{id:'C',lat:NaN,lng:81}]
  const result=await getShelterForecasts(points)
  assert.deepEqual(result.map(r=>[r.id,r.status]),[['A','ready'],['B','ready'],['C','unavailable']])
  assert.equal(result[2].weather,null)
  await getShelterForecasts(points)
  assert.equal(stub.mock.callCount(),1)
  await assert.rejects(getShelterForecasts([points[0],points[0]]),/distinct/)
})
test('a missing hour affects its shelter only',async t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-18T10:00:00+05:30'))
  t.mock.method(globalThis,'fetch',async url=>{
    const body=sample()
    if (url.includes('latitude=18.51')) body.hourly.apparent_temperature[19]=null
    return Response.json(body)
  })
  const result=await getShelterForecasts([{id:'bad',lat:18.51,lng:73.85},{id:'good',lat:18.53,lng:73.88}])
  assert.equal(result[0].status,'incomplete')
  assert.equal(result[0].weather.overnightFeelsLikeC,null)
  assert.equal(result[1].status,'ready')
})
