# Fit Log v96

Fit Log runs directly in a browser. The app has no build step or package dependencies.

## Update from v95

1. Export a backup in Fit Log and keep it outside the repository.
2. Extract the ZIP and copy its contents into the root of your existing FitLog repository. Keep `index.html`, `sw.js`, `js`, `css` and `icons` at the same level.
3. Publish all the files together. Open the usual URL on the same device and browser while online. Tap **Reload** when the update appears. If you see the old screen during installation, let the download finish and reload once more.

## Customize the three main lifts

Open **Settings → Lifting → Next session tips → Adjust progression**. The switch beside the row controls whether tips appear.

| Setting | Choices | Default |
| --- | --- | --- |
| Starting weight | Enter a weight for each lift or leave it blank | Auto |
| Weight increase per lift | 2.5, 5 or 10 lb / 1, 2.5 or 5 kg | 5 lb / 2.5 kg |
| RPE limit for progression | 7, 7.5 or 8 | 8 |
| Suggest an easy return after | 7, 14, 21 or 28 days | 14 days |
| Expand last workout in Log | On or off | Off |

Starting weight applies to the introductory sets. Auto uses about 85% of the heaviest set of 5–8 reps from the last three workouts without session labels. If there is no suitable set, enter your weight in Log. For an established lift, change the actual load in the work sets. The smallest increases require small plates.

Saving preferences recalculates targets from the existing log. **Reset** changes the form to its defaults. Tap **Save settings** to apply the reset. Your recorded weights, reps and RPE stay unchanged.

## Log a session

- Choose barbell bench press, squat or deadlift in **Log** or **Home → Workout → Next lifts**. Tap the equipment name to switch variants.
- Choose your session type. Tap **Plan** for the reason behind the target. On a main lift with a known weight, change the example RPE to compare six possible sessions. This preview never writes entries or changes settings.
- Tap **Use sets** and adjust each row to match what you actually lifted. Add warm-ups separately. Tap **…** beside a set to move it, mark it as your top set or remove it. A starred row shows a star in place of the dots. Tap the star to open the same menu.
- Rate the final work set. The highest reported work RPE counts. RPE 8 means two good reps in reserve. Warm-ups count towards total volume and stay out of strength records and training targets.
- Expand **Last workout** to see or copy previous sets. Expand the date row to backdate the workout or add a note. Tap **Save entry** after checking your actual reps.
- Open an entry in History and expand **Next target after this edit** to preview changes before saving. The exercise editor also has a **View training plan** section.

## How the program works

Two sets of five at RPE 6 or easier lead to three sets of five. Add up to two total reps at RPE 7 or lower and one at higher effort within your selected limit. Once you finish three sets of six within the limit, increase weight and start again at three sets of four. Three sets of at least five at RPE 6 or easier allow an earlier increase and another three sets of five.

An effort above the limit holds the target. Two comparable missed targets or sessions at RPE 9 or higher reduce the load by about 5%. Light practice, low energy and short sessions leave the main target unchanged. **Sick day** saves no workout. A recorded stop for pain pauses suggestions until you log a return session. Choose **Back after a break** when ready for an easier day.

## Local preview and tests

Run `python -m http.server 8000` in this folder and open http://localhost:8000. This address has separate storage from your published app. Run `npm test` with Node.js installed for the automated checks.

The package contains no personal workout data.
