# Stable Autofill

I built this because I kept typing the same education and work history into job applications. Stable saves those details in Chrome and fills the fields it recognizes when you press **Alt + Shift + F**.

[Try the interactive form](https://stable-autofill.vercel.app/)

## Try it

Open [Try Stable Autofill.html](Try%20Stable%20Autofill.html) from a downloaded copy of this repo. It runs offline with a fictional applicant, so you can try the form without installing anything.

## Install in Chrome

1. Download and extract this repo, or clone it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder.
4. Open Stable's settings and add your contact details, education, work history and résumés.
5. Open a job application and click the extension icon. Check the answers before you submit.

## What it does

- Fills common fields and remembers how you matched unfamiliar ones.
- Compares your résumés with the job description and flags missing answers.
- Helps with multi-step forms on sites including Workday, Greenhouse, Lever and Ashby. Support varies by employer.
- Keeps an application log and can draft answers from examples you choose.

Some forms save as soon as you type or move to the next step. Check the first page before turning on automatic steps.

## Privacy

The profile starts empty. Chrome stores your details and PDFs locally. Anyone with access to your browser profile may be able to read them.

Autofill works without AI. If you enable the [optional Windows writer](native/README.md), selected questions, job details and personal examples can go to the model. Full context can include contact details and résumé text.

[Detailed guide](docs/guide.md) · [Testing notes](docs/testing.md)
