/**
 * v2/js/modules/storyData.js
 * 심안: 묵검 — 4막 16장 완결 시나리오 & 24종 시네마틱 컷씬 데이터
 * (순수 데이터 모듈: Node.js 단위 테스트 및 도감 '이야기' 탭 공용)
 */

export const STORY_CUTSCENES = Object.freeze({
  /* ==================== 제1막: 폐허의 도성 ==================== */
  stage_intro_1: Object.freeze({
    id: 'stage_intro_1',
    act: 1,
    stageId: 1,
    kicker: '서장 · 폐허의 도성',
    title: '눈을 감고 검을 들다',
    bgArt: 1,
    mood: 'ash',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '검은 달이 도성 위로 떠오른 밤, 하늘이 찢어지며 천 년 묵은 원념이 거리로 쏟아졌다.',
        sfx: 'gong'
      },
      {
        speaker: '해설',
        role: 'narration',
        text: '불타 무너진 저잣거리 한가운데, 두 눈을 잃은 검객이 묵검의 손잡이를 고쳐 쥔다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '흑월의 밤에 두 눈의 빛을 바쳤으나, 원념의 결을 읽는 심안은 더 또렷하다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '봉인석 파편으로 벼린 묵검으로 밤을 가르마. 살아남은 자들의 새벽이 올 때까지.',
        sfx: 'bell'
      }
    ])
  }),

  stage_intro_2: Object.freeze({
    id: 'stage_intro_2',
    act: 1,
    stageId: 2,
    kicker: '제1막 제2장',
    title: '무너진 성문의 울음',
    bgArt: 2,
    mood: 'ash',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '장터를 지나 성문 앞에 이르자, 부서진 성곽 틈에서 쇠사슬 끌리는 소리가 울려 퍼진다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '성문을 지키던 병사들마저 원혼이 되었군. 가로와 세로 두 획으로 얽힌 원념을 끊어 주마.',
        sfx: 'bell'
      }
    ])
  }),

  stage_intro_3: Object.freeze({
    id: 'stage_intro_3',
    act: 1,
    stageId: 3,
    kicker: '제1막 제3장',
    title: '서낭당 너머 대숲',
    bgArt: 3,
    mood: 'ash',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '도성 외곽 대나무 골짜기. 바람도 없는데 대숲이 일제히 흔들리며 찢어지는 울음이 번진다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '사방에서 덮쳐 오는구나. 허공을 가르는 꺾인 획으로 놈들의 포위를 뚫고 나가겠다.',
        sfx: 'bell'
      }
    ])
  }),

  stage_intro_4: Object.freeze({
    id: 'stage_intro_4',
    act: 1,
    stageId: 4,
    kicker: '제1막 결전 · 붉은 달',
    title: '도깨비 불이 타오르는 밤',
    bgArt: 4,
    mood: 'blood',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '대숲을 벗어나자 붉은 달빛 아래 거대한 철퇴를 끌어당기는 굉음이 땅을 울린다.',
        sfx: 'gong'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '도성을 불태운 화근이 바로 앞이다. 네 가지 검획을 모두 열어 끝을 보겠다.',
        sfx: 'bell'
      }
    ])
  }),

  boss_enter_4: Object.freeze({
    id: 'boss_enter_4',
    act: 1,
    stageId: 4,
    kicker: '제1막 보스 대치',
    title: '도깨비 대장',
    bgArt: 4,
    mood: 'blood',
    beats: Object.freeze([
      {
        speaker: '도깨비 대장',
        role: 'boss',
        text: '하하! 눈먼 놈이 쇠방망이를 받겠다고? 뼈째 빻아 잿더미로 돌려보내 주마!',
        sfx: 'gong'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '거친 바람 소리만으로도 네 철퇴의 궤적이 보인다. 한 획이면 족하다.',
        sfx: 'bell'
      }
    ])
  }),

  act_clear_1: Object.freeze({
    id: 'act_clear_1',
    act: 1,
    stageId: 4,
    kicker: '제1막 완결',
    title: '잿더미 너머의 향내',
    bgArt: 4,
    mood: 'ash',
    beats: Object.freeze([
      {
        speaker: '도깨비 대장',
        role: 'boss',
        text: '크윽… 눈먼 칼날에 내 뿔이 꺾이다니… 허나 산사의 아홉 꼬리가 이미 눈을 떴다…!',
        sfx: 'gong'
      },
      {
        speaker: '해설',
        role: 'narration',
        text: '도깨비 대장이 검은 먹물로 흩어지자, 북쪽 설산 자락에서 희미한 향내와 여우 울음이 실려 온다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '도성의 불길은 시작일 뿐이었나. 안개 산사로 향한다.',
        sfx: 'bell'
      }
    ])
  }),

  /* ==================== 제2막: 안개 산사 ==================== */
  stage_intro_5: Object.freeze({
    id: 'stage_intro_5',
    act: 2,
    stageId: 5,
    kicker: '제2막 개막 · 안개 산사',
    title: '구름에 잠긴 석탑',
    bgArt: 5,
    mood: 'frost',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '도성을 벗어난 발걸음이 안개 낀 설산 사찰로 향한다. 종소리는 울리나 치는 이가 없다.',
        sfx: 'gong'
      },
      {
        speaker: '해설',
        role: 'narration',
        text: '짙은 안개가 시야의 고리를 조여 오며, 창귀와 원혼들이 바위 틈에서 기어 나온다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '눈이 안 보이는 내게 안개 따위는 장막이 못 된다. 종소리의 결을 따라 베어 나가마.',
        sfx: 'bell'
      }
    ])
  }),

  stage_intro_6: Object.freeze({
    id: 'stage_intro_6',
    act: 2,
    stageId: 6,
    kicker: '제2막 제6장',
    title: '눈 밑의 꺼지지 않은 향',
    bgArt: 6,
    mood: 'frost',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '설산 폐사찰의 무너진 법당. 얼어붙은 석불 앞에 누군가 피워 둔 향불만 붉게 타고 있다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '달콤한 향기 뒤에 살기가 숨어 있군. 환혹에 취하기 전에 길을 열겠다.',
        sfx: 'bell'
      }
    ])
  }),

  stage_intro_7: Object.freeze({
    id: 'stage_intro_7',
    act: 2,
    stageId: 7,
    kicker: '제2막 제7장',
    title: '고목에 깃든 원혼',
    bgArt: 7,
    mood: 'frost',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '잎이 모두 진 천년 고목의 뿌리가 산길을 휘감고, 그 사이로 붉은 여우불이 넘실댄다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '산문까지 한 걸음 남았다. 뿌리째 베어 길을 트겠다.',
        sfx: 'bell'
      }
    ])
  }),

  stage_intro_8: Object.freeze({
    id: 'stage_intro_8',
    act: 2,
    stageId: 8,
    kicker: '제2막 결전 · 무명 산문',
    title: '아홉 꼬리의 웃음',
    bgArt: 8,
    mood: 'frost',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '이름 없는 절의 마지막 산문 앞. 설산의 안개가 소용돌이치며 아홉 개의 흰 꼬리가 모습을 드러낸다.',
        sfx: 'gong'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '네 웃음소리, 예전에 들은 적이 있다. 내 눈을 앗아간 그날 밤의 안개와 같구나.',
        sfx: 'bell'
      }
    ])
  }),

  boss_enter_8: Object.freeze({
    id: 'boss_enter_8',
    act: 2,
    stageId: 8,
    kicker: '제2막 보스 대치',
    title: '구미호',
    bgArt: 8,
    mood: 'frost',
    beats: Object.freeze([
      {
        speaker: '구미호',
        role: 'boss',
        text: '어머, 두 눈을 바쳐 심안을 얻은 검객이 여기까지 왔네? 하지만 내 아홉 꼬리의 환혹도 베어낼 수 있을까?',
        sfx: 'gong'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '거짓된 형상은 보지 않는다. 오직 살아 있는 숨결 하나만 베어내겠다.',
        sfx: 'bell'
      }
    ])
  }),

  act_clear_2: Object.freeze({
    id: 'act_clear_2',
    act: 2,
    stageId: 8,
    kicker: '제2막 완결',
    title: '갈라진 산문, 붉은 나락',
    bgArt: 8,
    mood: 'blood',
    beats: Object.freeze([
      {
        speaker: '구미호',
        role: 'boss',
        text: '아아… 안개가 걷히네… 허나 붉은 달 아래 명부를 쥔 사자가 이미 네 이름을 적어 두었단다…',
        sfx: 'gong'
      },
      {
        speaker: '해설',
        role: 'narration',
        text: '산문 너머 절벽 아래로 핏빛 달이 걸린 나락의 강이 모습을 드러낸다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '내 이름이 적힌 명부라면, 직접 가서 찢어 버리면 될 일이다.',
        sfx: 'bell'
      }
    ])
  }),

  /* ==================== 제3막: 혈월의 나락 ==================== */
  stage_intro_9: Object.freeze({
    id: 'stage_intro_9',
    act: 3,
    stageId: 9,
    kicker: '제3막 개막 · 혈월의 나락',
    title: '붉은 돌이 숨 쉬는 제단',
    bgArt: 9,
    mood: 'blood',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '붉은 달이 뼈의 강 위로 내려앉으며 나락의 문이 열렸다. 공기마저 쇠비린내로 묵직하다.',
        sfx: 'gong'
      },
      {
        speaker: '해설',
        role: 'narration',
        text: '산 자와 죽은 자의 경계에서 무당의 방울과 저승의 쇠사슬이 묵검의 칼날을 부른다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '제단의 주술이 귀물들을 되살리고 있군. 한 획의 망설임도 허용하지 않겠다.',
        sfx: 'bell'
      }
    ])
  }),

  stage_intro_10: Object.freeze({
    id: 'stage_intro_10',
    act: 3,
    stageId: 10,
    kicker: '제3막 제10장',
    title: '마른 강바닥의 뱃사공',
    bgArt: 10,
    mood: 'blood',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '물 대신 마른 뼈가 쌓인 강바닥. 안개 너머로 삿대를 젓는 소리가 가까이 다가온다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '건널 삯 대신 칼날을 건네주마. 나를 막는 것은 모두 벤다.',
        sfx: 'bell'
      }
    ])
  }),

  stage_intro_11: Object.freeze({
    id: 'stage_intro_11',
    act: 3,
    stageId: 11,
    kicker: '제3막 제11장',
    title: '달이 가장 가까운 성벽',
    bgArt: 11,
    mood: 'blood',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '혈월 성채의 좁은 성벽 위, 붉은 달빛을 등진 귀물들이 화살과 창을 겨눈다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '숨 돌릴 틈조차 주지 않겠다는 뜻인가. 그렇다면 더 빠르게 베어 넘길 뿐.',
        sfx: 'bell'
      }
    ])
  }),

  stage_intro_12: Object.freeze({
    id: 'stage_intro_12',
    act: 3,
    stageId: 12,
    kicker: '제3막 결전 · 나락의 심연',
    title: '검은 달이 떨어지는 자리',
    bgArt: 12,
    mood: 'blood',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '성채의 끝에 서자 하늘이 갈라지고, 검은 도포를 두른 사자가 붉은 명부를 펼친 채 기다리고 있다.',
        sfx: 'gong'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '저승사자여, 내 목숨을 거두려 왔다면 먼저 이 묵검부터 받아 내 보아라.',
        sfx: 'bell'
      }
    ])
  }),

  boss_enter_12: Object.freeze({
    id: 'boss_enter_12',
    act: 3,
    stageId: 12,
    kicker: '제3막 보스 대치',
    title: '저승사자',
    bgArt: 12,
    mood: 'blood',
    beats: Object.freeze([
      {
        speaker: '저승사자',
        role: 'boss',
        text: '명부에 네 이름이 적혔다. 눈을 잃고도 칼을 놓지 않은 망령아, 순순히 쇠사슬을 받아라.',
        sfx: 'gong'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '천 년의 원념을 봉인하기 전까지는 죽을 수 없다. 그 낫도, 명부도 함께 베어 주마!',
        sfx: 'bell'
      }
    ])
  }),

  act_clear_3: Object.freeze({
    id: 'act_clear_3',
    act: 3,
    stageId: 12,
    kicker: '제3막 완결',
    title: '찢어진 명부, 무간의 문',
    bgArt: 12,
    mood: 'abyss',
    beats: Object.freeze([
      {
        speaker: '저승사자',
        role: 'boss',
        text: '믿을 수 없군… 명부를 찢고도 걸음을 멈추지 않겠다면, 심연 바닥의 용왕을 직접 마주해 보아라.',
        sfx: 'gong'
      },
      {
        speaker: '해설',
        role: 'narration',
        text: '붉은 달이 부서지며 옥빛 비늘의 기운이 심연 깊숙한 곳에서 솟구친다. 모든 재앙의 근원이 깨어났다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '드디어 마지막 관문이다. 무간의 심연으로 내려간다.',
        sfx: 'bell'
      }
    ])
  }),

  /* ==================== 제4막: 무간의 심연 ==================== */
  stage_intro_13: Object.freeze({
    id: 'stage_intro_13',
    act: 4,
    stageId: 13,
    kicker: '제4막 개막 · 무간의 심연',
    title: '끝없는 핏빛 회랑',
    bgArt: 9,
    mood: 'abyss',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '나락 너머 무간의 심연. 하늘을 삼킨 옥빛 비늘의 숨결이 회랑 전체를 진동시킨다.',
        sfx: 'gong'
      },
      {
        speaker: '해설',
        role: 'narration',
        text: '수살귀와 장산범이 지키는 마지막 길목. 한 번의 방심이 곧 영원한 침묵이 된다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '두려움은 이미 오래전에 버렸다. 심안이 가리키는 끝까지 걸어간다.',
        sfx: 'bell'
      }
    ])
  }),

  stage_intro_14: Object.freeze({
    id: 'stage_intro_14',
    act: 4,
    stageId: 14,
    kicker: '제4막 제14장',
    title: '망각의 검은 물결',
    bgArt: 10,
    mood: 'abyss',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '이름을 잊은 자만 건널 수 있다는 망각의 나루. 검은 물결 위로 물귀신들의 손이 솟아오른다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '이름 따위는 잊어도 좋다. 베어야 할 원념과 지켜야 할 약속만은 잊지 않는다.',
        sfx: 'bell'
      }
    ])
  }),

  stage_intro_15: Object.freeze({
    id: 'stage_intro_15',
    act: 4,
    stageId: 15,
    kicker: '제4막 제15장',
    title: '검은 누각의 마지막 수비',
    bgArt: 11,
    mood: 'abyss',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '용왕의 둥지 앞 검은 누각. 칠흑의 정예 귀물들이 마지막 방어선을 펼치고 검객을 맞이한다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '이 문만 넘으면 끝이다. 그동안 익힌 모든 획과 각인을 여기에 쏟겠다.',
        sfx: 'bell'
      }
    ])
  }),

  stage_intro_16: Object.freeze({
    id: 'stage_intro_16',
    act: 4,
    stageId: 16,
    kicker: '최종장 · 심안의 끝',
    title: '모든 획이 모이는 마지막 달빛',
    bgArt: 12,
    mood: 'abyss',
    beats: Object.freeze([
      {
        speaker: '해설',
        role: 'narration',
        text: '심연의 가장 깊은 제단. 천 년의 한을 품은 거대한 옥빛 이무기가 똬리를 틀며 하늘을 향해 포효한다.',
        sfx: 'gong'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '도성의 불길도, 설산의 안개도, 나락의 붉은 달도 모두 네 원념에서 비롯되었구나.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '눈을 감아도 보이는 마지막 일섬으로, 천 년의 밤을 여기서 끝내겠다.',
        sfx: 'bell'
      }
    ])
  }),

  boss_enter_16: Object.freeze({
    id: 'boss_enter_16',
    act: 4,
    stageId: 16,
    kicker: '최종 결전 대치',
    title: '이무기 용왕',
    bgArt: 12,
    mood: 'abyss',
    beats: Object.freeze([
      {
        speaker: '이무기 용왕',
        role: 'boss',
        text: '천 년의 원념을 품은 나를 작은 먹칼 따위로 베겠다고? 어리석은 필멸자여, 심연에 잠겨라!',
        sfx: 'gong'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '크기 따위는 상관없다. 한붓별의 마지막 획이 닫히는 순간, 너는 다시 잠들게 될 것이다.',
        sfx: 'bell'
      }
    ])
  }),

  ending_true: Object.freeze({
    id: 'ending_true',
    act: 4,
    stageId: 16,
    kicker: '종장 · 진 엔딩',
    title: '먹물이 걷히고 새벽이 오다',
    bgArt: 1,
    mood: 'dawn',
    beats: Object.freeze([
      {
        speaker: '이무기 용왕',
        role: 'boss',
        text: '크아아악… 눈을 감고도 하늘의 별을 그리는 자가 있다니… 천 년의 꿈이… 여기서 멈추는구나…',
        sfx: 'gong'
      },
      {
        speaker: '해설',
        role: 'narration',
        text: '마지막 한붓별이 허공에 새겨지자, 이무기 용왕의 거대한 몸이 옥빛 먹물로 흩어지며 봉인 속으로 가라앉는다.',
        sfx: 'bell'
      },
      {
        speaker: '해설',
        role: 'narration',
        text: '붉은 달이 서쪽 산 너머로 기울고, 불탄 도성과 설산 사찰 위로 오래간만에 맑은 아침 햇살이 스며든다.',
        sfx: 'bell'
      },
      {
        speaker: '심안',
        role: 'hero',
        text: '이제 방울 소리가 멎었구나. 밤은 끝났다.',
        sfx: 'bell'
      },
      {
        speaker: '해설',
        role: 'narration',
        text: '눈먼 검객은 묵검을 칼집에 밀어 넣으며 조용히 몸을 돌린다. 바람에 흩날리는 도포 자락 뒤로, 새벽의 도성이 다시 숨을 쉬기 시작한다.',
        sfx: 'gong'
      }
    ])
  })
});

export const STORY_ORDER = Object.freeze([
  'stage_intro_1', 'stage_intro_2', 'stage_intro_3', 'stage_intro_4', 'boss_enter_4', 'act_clear_1',
  'stage_intro_5', 'stage_intro_6', 'stage_intro_7', 'stage_intro_8', 'boss_enter_8', 'act_clear_2',
  'stage_intro_9', 'stage_intro_10', 'stage_intro_11', 'stage_intro_12', 'boss_enter_12', 'act_clear_3',
  'stage_intro_13', 'stage_intro_14', 'stage_intro_15', 'stage_intro_16', 'boss_enter_16', 'ending_true'
]);

export function getStoryCutscene(id) {
  return (id && STORY_CUTSCENES[id]) || null;
}

/** Phase 7: 막 보스 봉인 컷씬 2지선다 서사 축복 (다음 판 버프 연동) */
export const STORY_SEAL_CHOICES = Object.freeze([
  Object.freeze({
    id: 'purify',
    label: '정화 봉인',
    desc: '다음 판 보호막 +25 · 리롤 +1',
    toast: '정화 봉인 선택 — 다음 판 보호막 +25 · 리롤 +1'
  }),
  Object.freeze({
    id: 'absorb',
    label: '먹기 흡수',
    desc: '다음 판 시작 참 60% · 공력 +15%',
    toast: '먹기 흡수 선택 — 다음 판 시작 참 60% · 공력 +15%'
  })
]);
