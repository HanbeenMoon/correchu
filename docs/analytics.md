# 쓴 횟수 세기, 설계만 · Counting use, a design only

[English](#english)

## 한국어 요약

**지금 앱에는 이 기능이 없어요.** 코렉추는 아무것도 세지 않고, 아무것도 보내지 않아요. 이 문서는 나중에 만든다면 어떻게 만들지를 적은 설계예요.

- **알고 싶은 것은 두 가지예요.** 사람들이 카드를 열어 보는지, 연 카드를 정말 저장하거나 공유하는지.
- **세는 것**: 카드를 연 횟수(종류별)와 카드를 내보낸 횟수(종류, 크기, 저장·복사·공유). 숫자만 하나씩 늘어나요. 언제 눌렀는지는 적지 않아요.
- **세지 않는 것**: 카드에 쓰인 내용, 이름, 장소, 잰 값, 아픈 정도, 운동 이름, 영상 주소, 날짜와 시각. 사람이나 기기를 알아볼 수 있는 번호도 만들지 않아요.
- **처음에는 꺼져 있어요.** 설정에서 직접 켠 뒤부터 세고, 끄면 그때까지 센 것도 바로 지워요.
- **밖으로 보내지 않아요.** 내 기기에서 볼 수 있고, 내가 글로 복사해서 건넬 때만 밖으로 나가요.
- **데모와 홈페이지에서는 세지 않아요.** 데모는 아무것도 남기지 않는다는 약속이 먼저예요.
- **앱에 아무것도 넣지 않아도 볼 수 있는 숫자**가 이미 있어요. 앱을 내려받은 횟수, SNS 프로필의 링크를 누른 횟수 같은 것이에요. 맨 아래 표에 있어요.

동의한 사람의 숫자를 만든 사람이 받는 기능은 이 설계에 없어요. 그것은 따로 정할 일이고, 정하기 전에 답할 물음을 [아래](#sending-is-not-part-of-this)에 적었어요.

## English

**Nothing here is built.** The app counts nothing and sends nothing. This is how counting would work if it were added.

### What it should answer

1. Do people open a card at all, and of which kind?
2. Does an opened card leave the app, in which shape and by which way?

Whether saved videos really become routines that get done is a question about one person's own records, and the calendar shows it to that person already. It needs no counting.

### Events

A closed list. Anything else is refused.

| Name | Counts when | Fields and all their values |
| --- | --- | --- |
| `card.open` | the card screen has drawn its first card | `kind`: `done`, `measure`, `month` |
| `card.give` | a save, a copy or a share that the person started has ended without an error and without a cancel | `kind` as above; `size`: `feed`, `story`; `way`: `save`, `copy`, `share`, `hold` |

`hold` is the phone's way without a share sheet: the picture is shown to be pressed and held. The app cannot see whether that happens, so showing it counts. The Mac's share menu tells the app that it was closed, not what was chosen, so opening it counts. These numbers therefore say "handed over", never "posted".

### How it is kept

```json
{ "v": 1, "since": "2026-12", "counts": { "card.open done": 3, "card.give done story share": 1 } }
```

- On the Mac in `usage.json` in the data folder, written like the other records; on the phone under `correchu.usage` in the browser's storage. The two are never put together.
- Totals only: no times, no days, no order of events, and no number that stands for a person, a device or an installation. `since` is the month in which counting was switched on, so that a total can be read at all.
- Never kept: what stands on a card or which parts were switched on, names, places, values, pain, movements, routines, addresses.

### Consent

- A switch under Settings > Privacy, off at first. The first start does not ask about it and nothing brings it up later. While it is off nothing is counted, not even in memory.
- Next to the switch: 카드를 몇 번 만들고 내보냈는지 이 기기 안에서만 세어 둬요. Under it, once it is on, the totals in plain words, a button that deletes them and one that copies exactly the words on the screen.
- Switching it off deletes the totals at once. So does deleting all records.

### In the code

- `shared/usage.mjs`: the table above as data, `count(usage, name, fields)` that returns the next state and refuses any other name, field or value, and `say(usage)` for the lines that are shown and copied.
- One call in each of the two card screens, and nowhere else.
- Tests that belong to it: while it is off the storage does not change by a byte; unknown fields are refused; no request leaves while cards are made and given away; deleting removes the file; the demo leaves no trace.
- A line in the table of [PRIVACY.md](../PRIVACY.md), in the same change.

### Sending is not part of this

There is no address, no queue and no "send later" here. If the maker ever wants numbers from people who agree to it, that is a decision of its own, to be made in the open, and these questions come first: what for, and which numbers exactly; who receives them, where they are kept and for how long; how somebody takes them back; what about people under 14, for whom a parent has to agree in Korea. Until they are answered, the sentence in PRIVACY.md holds: no account, no statistics, no upload.

### What can be known today without it

| Question | Where | Mind that |
| --- | --- | --- |
| How often was the app downloaded? | the releases on GitHub, with the command below | installs through `install.sh` count too, and so do the maker's own tests: note the number before a post and compare it afterwards |
| How many people open the repository, and from where? | Insights > Traffic on GitHub | only the owner sees it, and only the last 14 days |
| Which post or network brings people? | the networks' own insights: taps on the link in the profile | they need a professional or business account on some networks |
| How many people open the site or the phone page? | nobody can say | GitHub Pages gives no numbers, and the pages count nothing |
| What do people miss? | issues and answers to posts | |

```sh
gh api repos/HanbeenMoon/correchu/releases --jq '.[].assets[] | [.name, .download_count] | @tsv'
```
