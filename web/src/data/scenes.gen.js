// tools/render/post.py 가 만든 파일입니다. 손으로 고치지 마세요.
// 장면별 크기, 흐릿한 미리 그림(lq), 움직임에 쓰는 값(zn 가까움 기준 거리, hv 지평선 높이, fx 효과)
export const GEN = {
 "dawn-sea": {
  "w": 720,
  "h": 1280,
  "zn": 7.0,
  "hv": 0.36,
  "fx": {
   "water": 1,
   "warm": 1,
   "mist": 0.25,
   "sun": [
    0.5,
    0.5895447396872013
   ]
  },
  "avg": "#a48a53",
  "lq": "data:image/webp;base64,UklGRqQAAABXRUJQVlA4IJgAAAAwBQCdASoSACAAPsFWok2npKMiKAqo8BgJZACxHuIdDHLGrrjf7kp0BYLs9al+1IKRgAD+6TcdLdqusNCb8RbY8+BVDUZ3n9FzhrmOAXFCuXKsEo4PA4R49r2FHRM2XTv5LeX4PsDUcExamNA1TaT63zhjUtTca507txTtfCq7Y4QmNTVdzekw1x4vx5AwzLMi7BVmyQAAAA=="
 },
 "day-ridge": {
  "w": 720,
  "h": 1280,
  "zn": 600.0,
  "hv": 0.62,
  "fx": {
   "mist": 0.6
  },
  "avg": "#96927e",
  "lq": "data:image/webp;base64,UklGRngAAABXRUJQVlA4IGwAAADwBACdASoSACAAPrVCnUqnI6Kht/qoAOAWiWUAvdAh38aXQrjefutAqiJSsQ9RbCAA/urS8YpnfB4sgYNYepeNHJSv2FPw40RZf0IGD5xb/qSZAEL1dE9c0YykP0WIVfkA2ivOBrbSmhMwAAA="
 },
 "island-dusk": {
  "w": 720,
  "h": 1280,
  "zn": 8.0,
  "hv": 0.33,
  "fx": {
   "water": 1,
   "warm": 1,
   "mist": 0.2,
   "sun": [
    0.45861977826103795,
    0.6451710851585889
   ]
  },
  "avg": "#bfb2a7",
  "lq": "data:image/webp;base64,UklGRqoAAABXRUJQVlA4IJ4AAACQBQCdASoSACAAPsFYpU6npKMiKAgA8BgJQBYj3EaBTqgm5z5L5I9qu8y7hC7RdKfZuVu2FgD93haE/nH0BF2kB/rrTSu1xtxS3tY0X6KYvEgjKE8DsnuZc4eTrp6u4HO03MKWyWKY/6/vsSxtbZ9afShFXJxGxOj6MesOihiwgKOk6kizfcgZmHKUTHRlBLYxEZNRrYHYWlmjjZ0AAA=="
 },
 "lake": {
  "w": 720,
  "h": 1280,
  "zn": 4.0,
  "hv": 0.45,
  "fx": {
   "water": 1,
   "mist": 0.7
  },
  "avg": "#8a848c",
  "lq": "data:image/webp;base64,UklGRoIAAABXRUJQVlA4IHYAAAAwBQCdASoSACAAPsFQpE0npCOiMBgIAPAYCWUAtOg0cMEiEOIonC4aMmxqS62HU5J2AAD+w4m9/L6kXHVIzyhLYqCa8JteQoP7xDHwbo0drnyLs8DUlsFraoDJ2zB7U4QaAPJcFFyy+FfwUNJQgMtPhs8bnJAA"
 },
 "moon-jar": {
  "w": 720,
  "h": 1280,
  "zn": 2.6,
  "hv": -1.0,
  "fx": {
   "dust": 1,
   "warm": 1
  },
  "avg": "#54453b",
  "lq": "data:image/webp;base64,UklGRogAAABXRUJQVlA4IHwAAACQBACdASoSACAAPsFOokyno6MiMBgIAPAYCWcAxNg0b+AqKeWuv7c3kgOasAAA/uvJ253NxW6ZxIUwdOKzaw8cRho1PG6FXwr4NCUz3D200DKebFOntWa1vNBjGfId7QM0z2Q2XTcYomuR5GgDdCl3erarr5ETnTu1AAAA"
 },
 "moon-sea": {
  "w": 720,
  "h": 1280,
  "zn": 7.0,
  "hv": 0.36,
  "fx": {
   "water": 1,
   "stars": 1,
   "moon": [
    0.5,
    0.4340677278538507,
    0.038
   ]
  },
  "avg": "#2e384f",
  "lq": "data:image/webp;base64,UklGRoYAAABXRUJQVlA4IHoAAABwBACdASoSACAAPsFMoEqnpCMhsBgMAPAYCWVpH0tHmXi1D+zDqWeD/vLVFAD+8RAm99dvbnpz/c7oKqrR4io8Gu9J7zE1RpV8TGWQ3txhpvbGSch0iBPLsDx4TrRbN59Yc4GunyvXd8tlfIF5WKmi0kPQVp9+dWAAAA=="
 },
 "rain-window": {
  "w": 720,
  "h": 1280,
  "zn": 0.3,
  "hv": -1.0,
  "fx": {
   "rain": 1,
   "bokeh": 1
  },
  "avg": "#4a4242",
  "lq": "data:image/webp;base64,UklGRiIBAABXRUJQVlA4IBYBAADwBgCdASoSACAAPsFWpE0npKOiKAqo8BgJYwCdMoM+bJhz/43pHAxWv51GK4SwTrE3rhgCrBV3CzoHfnfjcVr4AP77ZwwgOziqaVl0tOtqfkoJD8fCxozkTi9uXPSvzIn7JE9Y2P589Rzd8Tm8T5R1TjVFG2urczC8Knwrnoi1wqRaJ9whQcv9KIsE36YmQRFIbyO9x00V6QNr0/tOnEv/eZk7E6N0eAtE232RddCpN80zh5caWu+L7czdOiXUZTWW+bp5p2s7anOl8swbPYdnlMViwoHeGWWMlWlwZ2BksSXOPEOdumDeJPmH9ab9gk+tzF0W2TiR1icSdZeSn9z443VNPafSzR+ph2WRcj99uPjjbmJEAA=="
 },
 "ripple": {
  "w": 720,
  "h": 1280,
  "zn": 1.4,
  "hv": -1.0,
  "fx": {
   "water": 2,
   "ring": [
    0.5,
    0.6
   ]
  },
  "avg": "#647076",
  "lq": "data:image/webp;base64,UklGRrgAAABXRUJQVlA4IKwAAACQBQCdASoSACAAPsFapk6npSOiKAgA8BgJZwC/7YweOe7HoOsgXp+6XNef+H4rqDW5xsO6wAD+9/trlCJ8WLgNxhzdbyYBZue989+HETIS3XanFI1OGNuhn2ruEdiEoB3RVYiEG8M2047HUampSEchx6IwkevPrkMJfj4gmKIn//0eahvA78NBLm6Hv7yX4Pu/lMNNyXz8beWx7D1JQa6pZcN1NVNoKL8W+mAA"
 },
 "sand": {
  "w": 720,
  "h": 1280,
  "zn": 0.95,
  "hv": -1.0,
  "fx": {
   "dust": 1,
   "warm": 1
  },
  "avg": "#8f9091",
  "lq": "data:image/webp;base64,UklGRqIAAABXRUJQVlA4IJYAAABQBQCdASoSACAAPrlOnkqnJKKhsAwA4BcJZwCuHCHTLE98W4kWb0HHt1aZer544QXSHyYA/ucogNia76plaXJmmuXH7FsAC0xouJRBIH0aZIPqcP3Br9l73h9ecjYg3tRVOr93RfkTX0doDTLig6lhDpkEfA+9Vrd9Ic7zA5t7JqKX6PJGjnoyuRL3u9F+fJ6gsqsLAAA="
 },
 "snow-night": {
  "w": 720,
  "h": 1280,
  "zn": 3.0,
  "hv": 0.42,
  "fx": {
   "snow": 1,
   "flick": 1,
   "glow": [
    0.7592592592592593,
    0.5667829415491269
   ]
  },
  "avg": "#323e5c",
  "lq": "data:image/webp;base64,UklGRmYAAABXRUJQVlA4IFoAAAAwBACdASoSACAAPsFMn0qnpCKhsAgA8BgJYwAAW+s30/9cI9CfzUiLdQAA/u543NgAqH6tJpF5+3fH5Dm1MPsTAj7iVhb5PI8U7I//RkCo7Zc7lOeer5r4AAA="
 },
 "stars": {
  "w": 720,
  "h": 1280,
  "zn": 300.0,
  "hv": 0.2834,
  "fx": {
   "stars": 1
  },
  "avg": "#1e233b",
  "lq": "data:image/webp;base64,UklGRnYAAABXRUJQVlA4IGoAAAAQBACdASoSACAAPrFInEqnJCKht/qoAOAWCWNkM0ygFOs6BRYb9mnOAAD+8LfUcxvRkmmqOj5h8XXvztWx8knsDDNv9aqHA6k234OJPCrwoNQw3i8RiQQMZfWVyV9MVUs/AW8qINiAqAAA"
 },
 "sunbeam": {
  "w": 720,
  "h": 1280,
  "zn": 2.2,
  "hv": -1.0,
  "fx": {
   "dust": 1,
   "warm": 1
  },
  "avg": "#886e4e",
  "lq": "data:image/webp;base64,UklGRpwAAABXRUJQVlA4IJAAAABwBQCdASoSACAAPsFWo0wnpKMiMBgIAPAYCWUAnTNCxSHwpQDV0Smzldb/PF2eP1ICUtwAAP70JBRV36c88IoPsqPHfjxvAHOa7hLwf8fLvICbkSawq6DnIkyRsDgf30ch0evYziK6fr3J5HS8vSr6VyxspmSAVOxRndRQ4Ur2HMP75TBmHQ+oLscQa0c0AAA="
 }
};
