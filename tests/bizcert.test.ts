import assert from 'node:assert/strict'
import test from 'node:test'
import { looksLikeCertificate, parseCertificate, validBusinessNo } from '../src/lib/bizcert'

test('business number check digit', () => {
  assert.equal(validBusinessNo('123-81-12341'), true)
  assert.equal(validBusinessNo('123-81-12342'), false)
  assert.equal(validBusinessNo('123-45-6789'), false)
})

test('corporate certificate with spaced labels and two columns', () => {
  const text = `사 업 자 등 록 증
(법인사업자)
등록번호 : 123-81-12341
법인명(단체명) : 주식회사 렛츠코딩
대 표 자 : 홍 길 동
개 업 연 월 일 : 2020 년 03 월 02 일   법인등록번호 : 110111-1234567
사업장 소재지 : 전북특별자치도 전주시 덕진구 기린대로 100,
3층 301호 (금암동)
본 점 소 재 지 : 서울특별시 강남구 테헤란로 1
사업의 종류 : 업태 서비스업 종목 교육서비스`
  const f = parseCertificate(text)
  assert.deepEqual(f, {
    company: '주식회사 렛츠코딩',
    businessNo: '123-81-12341',
    ceo: '홍길동',
    address: '전북특별자치도 전주시 덕진구 기린대로 100, 3층 301호 (금암동)',
  })
  assert.equal(looksLikeCertificate(text, f), true)
})

test('individual certificate keeps the name apart from the birth date', () => {
  const f = parseCertificate(`사업자등록증
(일반과세자)
등록번호: 105-87-12345
상 호 : 렛츠카페   성 명 : 김철수   생 년 월 일 : 1980 년 01 월 01 일
개업연월일 : 2021 년 05 월 01 일
사업장소재지 : 서울특별시 마포구 월드컵로 10
사업의 종류 : 업태 음식점 종목 커피`)
  assert.deepEqual(f, {
    company: '렛츠카페',
    businessNo: '105-87-12345',
    ceo: '김철수',
    address: '서울특별시 마포구 월드컵로 10',
  })
})

test('홈택스 사업자등록증명 table with values on the same row and OCR-read dashes', () => {
  const f = parseCertificate(`사업자등록증명
상호(법인명) 전북교육원 사업자등록번호 214.02.12341
성명(대표자) 이영희 주민(법인)등록번호 800101-*******
사업장 소재지 전북특별자치도 완주군 이서면 혁신로 1`)
  assert.equal(f.company, '전북교육원')
  assert.equal(f.businessNo, '214-02-12341')
  assert.equal(f.ceo, '이영희')
  assert.equal(f.address, '전북특별자치도 완주군 이서면 혁신로 1')
})

test('고유번호증 for a non-profit body', () => {
  const f = parseCertificate(`고 유 번 호 증
고유번호 : 123-81-12341
단 체 명 : 전북코딩교사모임
대 표 자 : 박민수
소 재 지 : 전북특별자치도 전주시 완산구 효자로 225`)
  assert.equal(f.company, '전북코딩교사모임')
  assert.equal(f.ceo, '박민수')
  assert.equal(f.address, '전북특별자치도 전주시 완산구 효자로 225')
})

test('a photo of something else is not taken for a certificate', () => {
  const text = '오늘의 메뉴\n김치찌개 8,000원'
  assert.equal(looksLikeCertificate(text, parseCertificate(text)), false)
})
