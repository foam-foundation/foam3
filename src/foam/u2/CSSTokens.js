/**
* @license
* Copyright 2022 The FOAM Authors. All Rights Reserved.
* http://www.apache.org/licenses/LICENSE-2.0
*/

foam.CLASS({
  package: 'foam.u2',
  name: 'CSSTokens',
  documentation: 'Provides defaults tokens for styling FObjects, should be replaced in ctx or refined',

  /**
   * TODO:
   * Use the color generator to create these
  */
  cssTokens: [
    { name: 'blue50', value: '#D7E4FF' },
    { name: 'blue100', value: '#96B8F9' },
    { name: 'blue200', value: '#6795EE' },
    { name: 'blue300', value: '#366EDC' },
    { name: 'blue400', value: '#0A4AC6' },
    { name: 'blue500', value: '#04338D' },
    { name: 'blue600', value: '#022568' },
    { name: 'blue700', value: '#011B4E' },

    { name: 'yellow100', value: '#FFF3BF' },
    { name: 'yellow200', value: '#FFEFAC' },
    { name: 'yellow300', value: '#F9E48B' },
    { name: 'yellow400', value: '#F5DB6B' },
    { name: 'yellow500', value: '#DCC252' },
    { name: 'yellow600', value: '#BF9C06' },
    { name: 'yellow700', value: '#846B02' },
    { name: 'yellow50', value: '#FFFCEC' },

    { name: 'orange50', value: '#FFEEE2' },
    { name: 'orange100', value: '#FFC499' },
    { name: 'orange200', value: '#F9A264' },
    { name: 'orange300', value: '#F79651' },
    { name: 'orange400', value: '#FC7F27' },
    { name: 'orange500', value: '#EC6D14' },
    { name: 'orange600', value: '#B04A01' },
    { name: 'orange700', value: '#773100' },

    { name: 'purple50', value: '#F5EEFF' },
    { name: 'purple100', value: '#CEAFF6' },
    { name: 'purple200', value: '#B98AF5' },
    { name: 'purple300', value: '#9863DD' },
    { name: 'purple400', value: '#8843DF' },
    { name: 'purple500', value: '#702AC8' },
    { name: 'purple600', value: '#4D1299' },
    { name: 'purple700', value: '#2B0061' },

    { name: 'green50', value: '#E8FFED' },
    { name: 'green100', value: '#9AECAC' },
    { name: 'green200', value: '#77D98D' },
    { name: 'green300', value: '#59D374' },
    { name: 'green400', value: '#34CF56' },
    { name: 'green500', value: '#06A92A' },
    { name: 'green600', value: '#02801D' },
    { name: 'green700', value: '#005112' },

    { name: 'red50', value: '#FFEFF0' },
    { name: 'red100', value: '#FA9095' },
    { name: 'red200', value: '#F05B63' },
    { name: 'red300', value: '#E93F48' },
    { name: 'red400', value: '#E11721' },
    { name: 'red500', value: '#C40610' },
    { name: 'red600', value: '#96060D' },
    { name: 'red700', value: '#650005' },

    { name: 'grey50', value: '#F5F7FA' },
    { name: 'grey100', value: '#F0F2F5' },
    { name: 'grey200', value: '#E0E2E5' },
    { name: 'grey300', value: '#DADDE2' },
    { name: 'grey400', value: '#B2B6BD' },
    { name: 'grey500', value: '#6B778C' },
    { name: 'grey600', value: '#4B5768' },
    { name: 'grey700', value: '#494F59' },

    { name: 'warmGrey50', value: '#FBF9F6' },
    { name: 'warmGrey100', value: '#EDEAE5' },
    { name: 'warmGrey200', value: '#E7E4DF' },
    { name: 'warmGrey300', value: '#D1CDC5' },
    { name: 'warmGrey400', value: '#B1AEA7' },
    { name: 'warmGrey500', value: '#969289' },
    { name: 'warmGrey600', value: '#747067' },
    { name: 'warmGrey700', value: '#545048' },

    { name: 'black50', value: '#373737' },
    { name: 'black100', value: '#292929' },
    { name: 'black200', value: '#202020' },
    { name: 'black300', value: '#1B1B1B' },
    { name: 'black400', value: '#1C1C1C' },
    { name: 'black500', value: '#0F0F0F' },
    { name: 'black600', value: '#0C0C0C' },
    { name: 'black700', value: '#0D0D0D' },

    // True neutral greys (no blue cast, unlike grey*). Fills the gap between
    // black50 (#373737) and grey700 (#494F59) that dark-mode borders and
    // dividers need; Tailwind's neutral ramp. The ramp is shipped complete,
    // like the other palette ramps: a theme or app picks the step it needs
    // without adding one to this file first.
    { name: 'neutral50',  value: '#FAFAFA' },
    { name: 'neutral100', value: '#F5F5F5' },
    { name: 'neutral200', value: '#E5E5E5' },
    { name: 'neutral300', value: '#D4D4D4' },
    { name: 'neutral400', value: '#A3A3A3' },
    { name: 'neutral500', value: '#737373' },
    { name: 'neutral600', value: '#525252' },
    { name: 'neutral700', value: '#404040' },
    { name: 'neutral800', value: '#262626' },
    { name: 'neutral900', value: '#171717' },

    { name: 'primary50', value: '#FAEFF0' },
    { name: 'primary100', value: '#EFC7CA' },
    { name: 'primary200', value: '#DD888D' },
    { name: 'primary300', value: '#CA444C' },
    { name: 'primary400', value: '#B3333A' },
    { name: 'primary500', value: '#8F292E' },
    { name: 'primary600', value: '#6B1F23' },
    { name: 'primary700', value: '#4B1518' },

    { name: 'secondary50', value: '#F3FCFB' },
    { name: 'secondary100', value: '#CEF1EF' },
    { name: 'secondary200', value: '#A7E6E3' },
    { name: 'secondary300', value: '#7FDBD6' },
    { name: 'secondary400', value: '#55CFC8' },
    { name: 'secondary500', value: '#33B3AC' },
    { name: 'secondary600', value: '#288C87' },
    { name: 'secondary700', value: '#1D6561' },

    { name: 'tertiary50', value: '#FEF9F1' },
    { name: 'tertiary100', value: '#FCEED6' },
    { name: 'tertiary200', value: '#FAE2BA' },
    { name: 'tertiary300', value: '#F7D59A' },
    { name: 'tertiary400', value: '#F2BD61' },
    { name: 'tertiary500', value: '#EEA628' },
    { name: 'tertiary600', value: '#C98510' },
    { name: 'tertiary700', value: '#90600B' },

    { name: 'destructive50', value: '$red50' },
    { name: 'destructive100', value: '$red100' },
    { name: 'destructive200', value: '$red200' },
    { name: 'destructive300', value: '$red300' },
    { name: 'destructive400', value: '$red400' },
    { name: 'destructive500', value: '$red500' },
    { name: 'destructive600', value: '$red600' },
    { name: 'destructive700', value: '$red700' },

    { name: 'success50', value: '$green50' },
    { name: 'success100', value: '$green100' },
    { name: 'success200', value: '$green200' },
    { name: 'success300', value: '$green300' },
    { name: 'success400', value: '$green400' },
    { name: 'success500', value: '$green500' },
    { name: 'success600', value: '$green600' },
    { name: 'success700', value: '$green700' },

    { name: 'warn50', value: '$yellow50' },
    { name: 'warn100', value: '$yellow100' },
    { name: 'warn200', value: '$yellow200' },
    { name: 'warn300', value: '$yellow300' },
    { name: 'warn400', value: '$yellow400' },
    { name: 'warn500', value: '$yellow500' },
    { name: 'warn600', value: '$yellow600' },
    { name: 'warn700', value: '$yellow700' },

    { name: 'white', value: '#FFFFFF' },
    { name: 'black', value: '#000000' },

    // Status colours: the 400 step of each ramp in light. Dark steps two up to
    // 200, as textDestructive/textBrand do, so each reads as text on the dark
    // surface ($black200): red200 4.95:1, orange200 8.05:1, yellow200 14.12:1,
    // green200 9.38:1; at 400 red is 3.37:1, below the 4.5:1 text floor.
    { name: 'destructive', value: '#E11721', variants: { dark: { value: '$red200' } } },
    { name: 'info', value: '#FC7F27', variants: { dark: { value: '$orange200' } } },
    { name: 'warn', value: '#F5DB6B', variants: { dark: { value: '$yellow200' } } },
    { name: 'success', value: '#34CF56', variants: { dark: { value: '$green200' } } },

    // HINTS
    { name: 'hintBackground',         value:'#d9f6ff', variants: { dark: { value: '#0F2A3A' } }, description: 'Info hint fill: Info banners.' },
    { name: 'hintBorder',             value:'#a8ceef', variants: { dark: { value: '#1E4D6B' } }, description: 'Info hint border: Info banners.' },
    { name: 'hintText',               value:'#2170b5', variants: { dark: { value: '#7CC0F0' } }, description: 'Info hint text: Info banners.' },
    { name: 'hintImportantBackground', value:'#efe6ff', variants: { dark: { value: '#2A1A3F' } }, description: 'Important hint fill: Banners for notes that need attention.' },
    { name: 'hintImportantBorder',    value:'#c9b1ef', variants: { dark: { value: '#4D2E7A' } }, description: 'Important hint border: Banners for notes that need attention.' },
    { name: 'hintImportantText',      value:'#6e3fb8', variants: { dark: { value: '#C4A4F5' } }, description: 'Important hint text: Banners for notes that need attention.' },
    { name: 'hintWarningBackground',  value:'#fff2d9', variants: { dark: { value: '#3A2A0F' } }, description: 'Warning hint fill: Warning banners.' },
    { name: 'hintWarningBorder',      value:'#efc7a8', variants: { dark: { value: '#6B4D1E' } }, description: 'Warning hint border: Warning banners.' },
    { name: 'hintWarningText',        value:'#875e17', variants: { dark: { value: '#F0C87C' } }, description: 'Warning hint text: Warning banners.' },
    { name: 'hintDangerBackground',   value:'#ffd9d9', variants: { dark: { value: '#3A1414' } }, description: 'Danger hint fill: Error banners.' },
    { name: 'hintDangerBorder',       value:'#efa8a8', variants: { dark: { value: '#6B2626' } }, description: 'Danger hint border: Error banners.' },
    { name: 'hintDangerText',         value:'#a52222', variants: { dark: { value: '#F08C8C' } }, description: 'Danger hint text: Error banners.' },
    { name: 'hintSuccessBackground',  value:'#daffd9', variants: { dark: { value: '#123A14' } }, description: 'Success hint fill: Success banners.' },
    { name: 'hintSuccessBorder',      value:'#a8efa8', variants: { dark: { value: '#226B26' } }, description: 'Success hint border: Success banners.' },
    { name: 'hintSuccessText',        value:'#227218', variants: { dark: { value: '#8CE08C' } }, description: 'Success hint text: Success banners.' },
    // SEMANTIC TOKENS
    // For semantic tokens we use the term brand instead of primary for two reasons:
    // 1. Default, secondary, and tertiary are three variations of the semantic tokens so primary might cause confusion
    // 2. When theme semantic tokens are overriden, brand colour might be a mix of various random tokens that might be set up so "brand" offers a consistent easy to understand name

    // BG
    // Dark surfaces are dark grey, not black, and get lighter the higher they sit
    // (default < secondary < tertiary/hover). Pure black halos light text and
    // hides elevation; see NN/g, "Dark Mode: How Users Think About It".
    { name: 'backgroundDefault', value: '$white', variants: { dark: { value: '$black200' } }, description: 'Page background: Behind everything.' },
    { name: 'backgroundSecondary', value: '$grey50', variants: { dark: { value: '$black100' } }, description: 'Subtle background: Panels, table headers, the sidebar.' },
    { name: 'backgroundTertiary', value: '$grey100', variants: { dark: { value: '$black50' } }, description: 'Raised background: Cards and controls that sit one step up.' },
    { name: 'backgroundHover', value: '$backgroundTertiary', description: 'Hover background: Rows and menu items under the pointer.' },
    { name: 'backgroundBrand', value: '$primary400', variants: { dark: { value: '$primary300' } }, description: 'Brand fill: Primary buttons, checked boxes, active markers.' },
    { name: 'backgroundBrandSecondary', value: '$primary600', variants: { dark: { value: '$primary200' } }, description: 'Strong brand fill: Pressed and emphasised brand areas.' },
    { name: 'backgroundBrandTertiary', value: '$primary50', variants: { dark: { value: '$primary500' } }, description: 'Soft brand fill: Selected rows and menu items.' },
    // Inverse surfaces step toward the page: default is the strongest contrast
    // against backgroundDefault, secondary a step back. Light runs
    // $black700 < $grey500; dark runs $grey300 (light grey, not near-white,
    // same reason the dark surfaces are not pure black) > $grey400.
    { name: 'backgroundInverse', value: '$black700', variants: { dark: { value: '$grey300' } }, description: 'Inverse background: Tooltips, modal overlays, checked boxes, code snippets.' },
    { name: 'backgroundInverseSecondary', value: '$grey500', variants: { dark: { value: '$grey400' } }, description: 'Inverse, softer: Dialog buttons in MDDetailView, rule editor keys.' },
    { name: 'backgroundInverseTertiary', value: '$grey400', variants: { dark: { value: '$grey500' } }, description: 'Inverse, softest: Chips, popups, the date picker.' },
    // Destructive buttons keep the light ramp in dark. textOnDestructive is
    // $white in both modes and white on $destructive300 is 3.99:1, under the
    // 4.5:1 AA floor; $destructive400 gives 4.83:1 with white and 3.37:1
    // against $black200, so unlike backgroundBrand (blue400 is 2.18:1 against
    // the dark surface, hence its step to primary300) red needs no lighter step.
    { name: 'backgroundDestructive', value: '$destructive400', description: 'Danger fill: Delete buttons.' },
    { name: 'backgroundDestructiveSecondary', value: '$destructive500', description: 'Strong danger fill: Pressed delete buttons.' },
    { name: 'backgroundDestructiveTertiary', value: '$destructive50', variants: { dark: { value: '$destructive700' } }, description: 'Soft danger fill: Error banners and rows.' },
    // TEXT
    { name: 'textDefault', value: '$black', variants: { dark: { value: '$neutral100' } }, description: 'Main text: Headings and body copy.' },
    { name: 'textSecondary', value: '$grey700', variants: { dark: { value: '$neutral300' } }, description: 'Secondary text: Labels and supporting copy.' },
    { name: 'textTertiary', value: '$grey500', variants: { dark: { value: '$neutral400' } }, description: 'Quiet text: Placeholders, hints, timestamps.' },
    { name: 'dropdownIcon', value: 'currentColor'},

    { name: 'textBrand', value: '$primary400', variants: { dark: { value: '$primary200' } }, description: 'Brand text: Selected items, active tabs.' },
    { name: 'textBrandSecondary', value: '$primary700', variants: { dark: { value: '$primary50' } }, description: 'Strong brand text: Brand text on soft brand fills.' },
    { name: 'textBrandTertiary', value: '$primary50', variants: { dark: { value: '$primary500' } }, description: 'Soft brand text: Brand text on strong brand fills.' },
    { name: 'textDestructive', value: '$destructive400', variants: { dark: { value: '$destructive200' } }, description: 'Error text: Validation messages.' },
    { name: 'textOnBrand', value: '$white', description: 'Text on brand: Labels on primary buttons.' },
    { name: 'textOnInverse', value: '$white', variants: { dark: { value: '$black' } }, description: 'Text on inverse: Text in tooltips.' },
    { name: 'textOnDestructive', value: '$white', description: 'Text on danger: Labels on delete buttons.' },
    { name: 'link', value: '$blue200', variants: { dark: { value: '$blue100' } }, description: 'Links: Inline links.' },
    // STATUS (enum pills, badges, chips): one text/background pair per meaning.
    // Light is ink on a tint (700 on 50); dark inverts the pair on the ramp,
    // with text at 100 where 200 fell under 4.5:1 (warn 4.61:1, danger 6.10:1).
    { name: 'statusSuccessText',       value: '$success700',     variants: { dark: { value: '$success200' } }, description: 'Success pill text: Published, done, active.' },
    { name: 'statusSuccessBackground', value: '$success50',      variants: { dark: { value: '$success700' } }, description: 'Success pill fill: Published, done, active.' },
    { name: 'statusWarnText',          value: '$warn700',        variants: { dark: { value: '$warn100' } }, description: 'Warning pill text: Needs review, pending.' },
    { name: 'statusWarnBackground',    value: '$warn50',         variants: { dark: { value: '$warn700' } }, description: 'Warning pill fill: Needs review, pending.' },
    { name: 'statusDangerText',        value: '$destructive500', variants: { dark: { value: '$destructive100' } }, description: 'Danger pill text: Failed, blocked.' },
    // Same pair as backgroundDestructiveTertiary in both modes; one source.
    { name: 'statusDangerBackground',  value: '$backgroundDestructiveTertiary', description: 'Danger pill fill: Failed, blocked.' },
    { name: 'statusInfoText',          value: '$primary400',     variants: { dark: { value: '$primary200' } }, description: 'Info pill text: Running, new.' },
    { name: 'statusInfoBackground',    value: '$primary50',      variants: { dark: { value: '$primary700' } }, description: 'Info pill fill: Running, new.' },
    { name: 'statusNeutralText',       value: '$grey700',        variants: { dark: { value: '$neutral300' } }, description: 'Neutral pill text: Draft, archived.' },
    { name: 'statusNeutralBackground', value: '$grey100',        variants: { dark: { value: '$neutral700' } }, description: 'Neutral pill fill: Draft, archived.' },
    // BORDER COLOR
    // Dark borders use the neutral ramp, one step lighter than the surfaces they
    // sit on (lightest surface is $black50 #373737); grey* has a blue cast that
    // reads as a tint against true-grey surfaces.
    { name: 'borderXLight', value: '$grey50', variants: { dark: { value: '$neutral700' } }, description: 'Faint border: Row dividers.' },
    { name: 'borderLight', value: '$grey200', variants: { dark: { value: '$neutral600' } }, description: 'Light border: Cards and panels.' },
    { name: 'borderDefault', value: '$grey400', variants: { dark: { value: '$neutral500' } }, description: 'Border: Inputs and buttons.' },
    { name: 'borderStrong', value: '$grey700', variants: { dark: { value: '$neutral400' } }, description: 'Strong border: Emphasised outlines.' },
    { name: 'borderBrandXLight', value: '$primary50', variants: { dark: { value: '$primary700' } }, description: 'Faint brand border: Soft brand outlines.' },
    { name: 'borderBrandLight', value: '$primary100', variants: { dark: { value: '$primary400' } }, description: 'Light brand border: Hovered brand outlines.' },
    { name: 'borderBrand', value: '$primary400', variants: { dark: { value: '$primary200' } }, description: 'Brand border: Focused inputs.' },
    { name: 'borderBrandStrong', value: '$primary700', variants: { dark: { value: '$primary100' } }, description: 'Strong brand border: Pressed brand outlines.' }
  ].map(v => { v.class = 'foam.u2.ColorToken'; return v; }) // Add corresponding ColorToken classes for each token
    // Concat additional tokens that are not ColorTokens
  .concat([
    // Browser-native chrome (scrollbars, checkboxes, date pickers) follows this
    // via `color-scheme` on :root (AppStyles), so whatever sets the dark
    // variant on theme.activeVariants (foam.lang.Window: the stored pick, else
    // the OS setting) also flips native controls; inputs inherit it, no rule
    // of their own. The value is a keyword, not a colour, so it is a plain CSSToken:
    // variantKey alone makes the dark entry read, and no $hover/$foreground
    // forms get installed for a word.
    { name: 'colorScheme', value: 'light', variantKey: 'color', variants: { dark: { value: 'dark' } } },

    // GENERAL STYLE TOKENS
    { name: 'inputHeight', value: '34px' },
    { name: 'inputHorizontalPadding', value: '8px' },
    { name: 'inputVerticalPadding', value: '8px' },
    { name: 'inputBorderRadius', value: '4px' },

    // FONT
    { name: 'font1', value: `'Source Sans Pro', sans-serif` },
    { name: 'font-header', value: '$font1' }, // Use default font...
    { name: 'font-mono', value: '$font1' }, // ...unless theme specifies, otherwise
    { name: 'font-extra-light', value: '200' }, /* also 100 */
    { name: 'font-light', value: '300' },
    { name: 'font-normal', value: 'normal' }, /* 400 */
    { name: 'font-regular', value: '500' },
    { name: 'font-medium', value: '600' },
    { name: 'font-semi-bold', value: '700' },
    { name: 'font-bold', value: '800' },
    { name: 'font-extra-bold', value: '900' },

    { name: 'header-xl', value: '3.5rem' },
    { name: 'header-lg', value: '3rem' },
    { name: 'header-md', value: '2.4rem' },
    { name: 'header-sm', value: '2rem' },
    { name: 'header-xs', value: '1.6rem' },
    { name: 'header-xxs', value: '1.4rem' },
    { name: 'header-xxxs', value: '1.2rem' },

    // Body copy. The header ramp stops at 1.4rem; body-md is the 1.4rem
    // Fonts.js already sets on body, body-sm the step below it, so a view
    // asking for body text does not have to reach for a header token.
    { name: 'body-md', value: '1.4rem' },
    { name: 'body-sm', value: '1.2rem' }
  ])
  // SPACING SCALE (padding, margin, gap, inset)
  // Tailwind-named so anyone who has used Tailwind can guess the token: $space-4 is
  // Tailwind's 4. Fractional steps use an underscore because '.' separates class from
  // token in a $reference: Tailwind's 0.5 is $space-0_5.
  // Values are rem on FOAM's 10px root (foam.core.controller.Fonts sets :root to
  // 62.5%), so one Tailwind unit = 4px = 0.4rem here, not Tailwind's own 0.25rem.
  //   padding: $space-2 $space-4;  gap: $space-3;
  // The scale stops at space-24 (96px). Tailwind continues to 96 (384px), but those
  // steps size widths and heights, and no padding, margin or gap in src/foam/u2 goes
  // past 96px; every extra name is one more for a reader or a code assistant to pick
  // from or invent. If a larger step is ever needed, the full list is in commit
  // 0713bfa941 (space-28 .. space-96, 0.4rem per unit).
  .concat([
    // SPACING (padding, margin, gap, inset)
    // variantKey 'density' lets a theme serve compact/relaxed spacing through
    // theme.activeVariants.density, the same rail dark mode uses for 'color'.
    // No variants are defined yet; every token resolves to its value below.
    { name: 'space-0',   value: '0' },
    { name: 'space-px',  value: '1px' },
    { name: 'space-0_5', value: '0.2rem' }, // 2px
    { name: 'space-1',   value: '0.4rem' }, // 4px
    { name: 'space-1_5', value: '0.6rem' }, // 6px
    { name: 'space-2',   value: '0.8rem' }, // 8px
    { name: 'space-2_5', value: '1rem' },  // 10px
    { name: 'space-3',   value: '1.2rem' }, // 12px
    { name: 'space-3_5', value: '1.4rem' }, // 14px
    { name: 'space-4',   value: '1.6rem' }, // 16px
    { name: 'space-5',   value: '2rem' },  // 20px
    { name: 'space-6',   value: '2.4rem' }, // 24px
    { name: 'space-7',   value: '2.8rem' }, // 28px
    { name: 'space-8',   value: '3.2rem' }, // 32px
    { name: 'space-9',   value: '3.6rem' }, // 36px
    { name: 'space-10',  value: '4rem' },  // 40px
    { name: 'space-11',  value: '4.4rem' }, // 44px
    { name: 'space-12',  value: '4.8rem' }, // 48px
    { name: 'space-14',  value: '5.6rem' }, // 56px
    { name: 'space-16',  value: '6.4rem' }, // 64px
    { name: 'space-20',  value: '8rem' },  // 80px
    { name: 'space-24',  value: '9.6rem' }  // 96px
  ].map(v => { v.variantKey = 'density'; return v; }))
  // BORDER RADIUS SCALE, Tailwind-named ($radius is Tailwind's unsuffixed 'rounded').
  // Values are rem on FOAM's 10px root (foam.core.controller.Fonts sets :root to
  // 62.5%), so one Tailwind unit = 4px = 0.4rem here, not Tailwind's own 0.25rem.
  //   border-radius: $radius-lg;
  .concat([
    // BORDER RADIUS ($radius is Tailwind's unsuffixed 'rounded')
    { name: 'radius-none', value: '0' },
    { name: 'radius-sm',   value: '0.2rem' }, // 2px
    { name: 'radius',      value: '0.4rem' }, // 4px
    { name: 'radius-md',   value: '0.6rem' }, // 6px
    { name: 'radius-lg',   value: '0.8rem' }, // 8px
    { name: 'radius-xl',   value: '1.2rem' }, // 12px
    { name: 'radius-2xl',  value: '1.6rem' }, // 16px
    { name: 'radius-3xl',  value: '2.4rem' }, // 24px
    { name: 'radius-full', value: '9999px' }
  ])
  // ELEVATION SCALE, Tailwind-named. px on purpose: shadows should not grow with the
  // font size. Dark surfaces need a stronger shadow to read as raised, so each token
  // carries a dark variant (variantKey 'color' is what makes that variant apply).
  //   box-shadow: $shadow-md;
  .concat([
    // ELEVATION (px on purpose: shadows should not grow with the font size)
    { name: 'shadow-none',  value: '0 0 #0000' },
    { name: 'shadow-sm',    value: '0 1px 2px 0 rgb(0 0 0 / 0.05)', variantKey: 'color', variants: { dark: { value: '0 1px 2px 0 rgb(0 0 0 / 0.3)' } } },
    { name: 'shadow',       value: '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)', variantKey: 'color', variants: { dark: { value: '0 1px 3px 0 rgb(0 0 0 / 0.35), 0 1px 2px -1px rgb(0 0 0 / 0.3)' } } },
    { name: 'shadow-md',    value: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)', variantKey: 'color', variants: { dark: { value: '0 4px 6px -1px rgb(0 0 0 / 0.4), 0 2px 4px -2px rgb(0 0 0 / 0.35)' } } },
    { name: 'shadow-lg',    value: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)', variantKey: 'color', variants: { dark: { value: '0 10px 15px -3px rgb(0 0 0 / 0.45), 0 4px 6px -4px rgb(0 0 0 / 0.4)' } } },
    { name: 'shadow-xl',    value: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', variantKey: 'color', variants: { dark: { value: '0 20px 25px -5px rgb(0 0 0 / 0.5), 0 8px 10px -6px rgb(0 0 0 / 0.45)' } } },
    { name: 'shadow-2xl',   value: '0 25px 50px -12px rgb(0 0 0 / 0.25)', variantKey: 'color', variants: { dark: { value: '0 25px 50px -12px rgb(0 0 0 / 0.6)' } } },
    { name: 'shadow-inner', value: 'inset 0 2px 4px 0 rgb(0 0 0 / 0.05)', variantKey: 'color', variants: { dark: { value: 'inset 0 2px 4px 0 rgb(0 0 0 / 0.3)' } } }
  ])
  // Z-INDEX SCALE, Tailwind-named (0..50 in tens), for stacking inside one view:
  // a sticky header over its rows, a label under its input. Every honest local value
  // in src/foam/u2 is 10 or less.
  //   z-index: $z-10;
  .concat([
    // Z-INDEX, local
    { name: 'z-0',  value: '0' },
    { name: 'z-10', value: '10' },
    { name: 'z-20', value: '20' },
    { name: 'z-30', value: '30' },
    { name: 'z-40', value: '40' },
    { name: 'z-50', value: '50' }
  ])
  // Z-INDEX LAYERS, for elements that float over the whole page. Before these,
  // 18 views set z-index: 1000 by hand (modals, dropdowns, a loading overlay, a side
  // nav, a toast) and the DOM order decided which one showed on top.
  // The order comes from how FOAM renders: foam.u2.dialog.Popup is position: fixed
  // with its own z-index, so it starts a stacking context and anything inside a modal
  // competes only with its siblings, never with the page. A popup opened inside a
  // modal therefore does not need to outrank the modal. Tooltips and toasts are the
  // exception: they are written straight onto document.body, leave the modal's
  // context, and must sit above $z-modal on their own.
  // A click-away scrim that belongs to a popup also uses $z-nav: it has to cover the
  // page, and the popup rendered after it has to cover the scrim.
  // Gaps of 100 leave room for a local $z-10 on top of a layer.
  //   z-index: $z-modal;
  .concat([
    // Z-INDEX, page layers
    { name: 'z-nav',     value: '100' }, // app chrome: top nav, menu bar, side nav
    { name: 'z-popup',   value: '200' }, // anchored to a control: dropdown, menu, date picker
    { name: 'z-modal',   value: '300' }, // full-viewport scrim: dialog, loading, drag overlay
    { name: 'z-tooltip', value: '400' }, // appended to document.body, must clear a modal
    { name: 'z-toast',   value: '500' }  // reports the outcome of a modal action, so above it
  ])
  // MOTION SCALE, Tailwind-named durations and easings.
  //   transition: opacity $duration-150 $ease-in-out;
  .concat([
    // MOTION
    { name: 'duration-75',   value: '75ms' },
    { name: 'duration-100',  value: '100ms' },
    { name: 'duration-150',  value: '150ms' },
    { name: 'duration-200',  value: '200ms' },
    { name: 'duration-300',  value: '300ms' },
    { name: 'duration-500',  value: '500ms' },
    { name: 'duration-700',  value: '700ms' },
    { name: 'duration-1000', value: '1000ms' },
    { name: 'ease-linear',   value: 'linear' },
    { name: 'ease-in',       value: 'cubic-bezier(0.4, 0, 1, 1)' },
    { name: 'ease-out',      value: 'cubic-bezier(0, 0, 0.2, 1)' },
    { name: 'ease-in-out',   value: 'cubic-bezier(0.4, 0, 0.2, 1)' }
  ]),

  javaCode: `
  public static CSSToken get(foam.lang.X x, String name) {
    String cnst = foam.util.StringUtil.constantize(name);
    try {
      java.lang.reflect.Field field = CSSTokens.getOwnClassInfo().getObjClass().getDeclaredField(cnst);
      return (CSSToken) field.get(null);
    } catch ( NoSuchFieldException e ) {
      foam.core.logger.StdoutLogger.instance().error("CSSTokens, Token not found", name, cnst);
    } catch ( IllegalAccessException e ) {
      foam.core.logger.StdoutLogger.instance().error("CSSTokens", e);
    }
    return null;
  }
  `
});
