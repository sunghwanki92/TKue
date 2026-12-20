export const heading = "오늘의 작업"

export function count(items) {
  return items.filter(item => !item.done).length
}

export const action = "확인하기"
