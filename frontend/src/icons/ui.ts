// The icons of the user interface: Material Design Icons (Pictogrammers), the only file that knows the icon set.
import {
  mdiFormatIndentDecrease,
  mdiFormatIndentIncrease,
  mdiAccountMultipleOutline,
  mdiAccountOutline,
  mdiAirplane,
  mdiArrowDown,
  mdiArrowLeft,
  mdiArrowUp,
  mdiBabyCarriage,
  mdiBagSuitcaseOutline,
  mdiBasketOutline,
  mdiBathtubOutline,
  mdiBellOutline,
  mdiBike,
  mdiBookOpenVariant,
  mdiBookshelf,
  mdiBottleSodaOutline,
  mdiBriefcaseOutline,
  mdiBrushOutline,
  mdiBugOutline,
  mdiCalendarBlankOutline,
  mdiCalendarMonthOutline,
  mdiCalendarTodayOutline,
  mdiCameraOutline,
  mdiCarOutline,
  mdiCartOutline,
  mdiCash,
  mdiChefHat,
  mdiChevronDown,
  mdiChevronLeft,
  mdiChevronRight,
  mdiChevronUp,
  mdiClipboardCheckOutline,
  mdiClose,
  mdiCloudAlertOutline,
  mdiCloudCheckOutline,
  mdiCloudOffOutline,
  mdiCloudRemoveOutline,
  mdiCloudUploadOutline,
  mdiClockOutline,
  mdiCodeBraces,
  mdiCodeTags,
  mdiCoffeeOutline,
  mdiCogOutline,
  mdiContentCut,
  mdiDatabaseOutline,
  mdiDockRight,
  mdiDotsHorizontal,
  mdiDumbbell,
  mdiEmailOutline,
  mdiEyeOffOutline,
  mdiEyeOutline,
  mdiFileTreeOutline,
  mdiFlagOutline,
  mdiFolderMoveOutline,
  mdiFolderPlusOutline,
  mdiFormatListBulleted,
  mdiFormatListChecks,
  mdiGamepadVariantOutline,
  mdiGiftOutline,
  mdiGrillOutline,
  mdiHandBackRightOutline,
  mdiHeartOutline,
  mdiHomeOutline,
  mdiInformationOutline,
  mdiKettleOutline,
  mdiKeyboardOutline,
  mdiLightbulbOutline,
  mdiLinkVariant,
  mdiMagnify,
  mdiMapOutline,
  mdiMenu,
  mdiMinus,
  mdiMovieOpenOutline,
  mdiMusic,
  mdiOfficeBuildingOutline,
  mdiOpenInNew,
  mdiPailOutline,
  mdiPartyPopper,
  mdiPawOutline,
  mdiPencilOutline,
  mdiPhoneOutline,
  mdiPin,
  mdiPinOutline,
  mdiPineTree,
  mdiPlus,
  mdiPowerPlugOutline,
  mdiRefresh,
  mdiRepeat,
  mdiRocketLaunchOutline,
  mdiSchoolOutline,
  mdiServer,
  mdiShoeSneaker,
  mdiShoppingOutline,
  mdiSofaOutline,
  mdiStar,
  mdiStarOutline,
  mdiStethoscope,
  mdiSwapHorizontal,
  mdiTagOutline,
  mdiTent,
  mdiText,
  mdiTrashCanOutline,
  mdiTshirtCrewOutline,
  mdiTuneVariant,
  mdiUmbrellaOutline,
  mdiViewColumnOutline,
  mdiViewGridOutline,
  mdiWaterOutline,
  mdiWrenchOutline,
} from '@mdi/js'
import type { Component } from 'svelte'
import Icon from './Icon.svelte'

export type IconProps = { size?: number | string; class?: string }
const icon =
  (d: string): Component<IconProps> =>
  (internals, props) =>
    Icon(internals, { ...props, d })

// PURE: icons nothing imports stay out of the build.
export const IconAdjustments = /* @__PURE__ */ icon(mdiTuneVariant)
export const IconArrowDown = /* @__PURE__ */ icon(mdiArrowDown)
export const IconArrowLeft = /* @__PURE__ */ icon(mdiArrowLeft)
export const IconArrowUp = /* @__PURE__ */ icon(mdiArrowUp)
export const IconBabyCarriage = /* @__PURE__ */ icon(mdiBabyCarriage)
export const IconBarbell = /* @__PURE__ */ icon(mdiDumbbell)
export const IconBasket = /* @__PURE__ */ icon(mdiBasketOutline)
export const IconBath = /* @__PURE__ */ icon(mdiBathtubOutline)
export const IconBell = /* @__PURE__ */ icon(mdiBellOutline)
export const IconBike = /* @__PURE__ */ icon(mdiBike)
export const IconBook = /* @__PURE__ */ icon(mdiBookOpenVariant)
export const IconBooks = /* @__PURE__ */ icon(mdiBookshelf)
export const IconBottle = /* @__PURE__ */ icon(mdiBottleSodaOutline)
export const IconBraces = /* @__PURE__ */ icon(mdiCodeBraces)
export const IconBriefcase = /* @__PURE__ */ icon(mdiBriefcaseOutline)
export const IconBrush = /* @__PURE__ */ icon(mdiBrushOutline)
export const IconBucket = /* @__PURE__ */ icon(mdiPailOutline)
export const IconBug = /* @__PURE__ */ icon(mdiBugOutline)
export const IconBuilding = /* @__PURE__ */ icon(mdiOfficeBuildingOutline)
export const IconBulb = /* @__PURE__ */ icon(mdiLightbulbOutline)
export const IconCalendar = /* @__PURE__ */ icon(mdiCalendarBlankOutline)
export const IconCalendarDue = /* @__PURE__ */ icon(mdiCalendarTodayOutline)
export const IconChecklist = /* @__PURE__ */ icon(mdiFormatListChecks)
export const IconCalendarMonth = /* @__PURE__ */ icon(mdiCalendarMonthOutline)
export const IconCamera = /* @__PURE__ */ icon(mdiCameraOutline)
export const IconCar = /* @__PURE__ */ icon(mdiCarOutline)
export const IconCash = /* @__PURE__ */ icon(mdiCash)
export const IconChefHat = /* @__PURE__ */ icon(mdiChefHat)
export const IconChevronDown = /* @__PURE__ */ icon(mdiChevronDown)
export const IconChevronLeft = /* @__PURE__ */ icon(mdiChevronLeft)
export const IconChevronRight = /* @__PURE__ */ icon(mdiChevronRight)
export const IconChevronUp = /* @__PURE__ */ icon(mdiChevronUp)
export const IconClipboardCheck = /* @__PURE__ */ icon(mdiClipboardCheckOutline)
export const IconClock = /* @__PURE__ */ icon(mdiClockOutline)
export const IconCloudCheck = /* @__PURE__ */ icon(mdiCloudCheckOutline)
export const IconCloudExclamation = /* @__PURE__ */ icon(mdiCloudAlertOutline)
export const IconCloudOff = /* @__PURE__ */ icon(mdiCloudOffOutline)
export const IconCloudUpload = /* @__PURE__ */ icon(mdiCloudUploadOutline)
export const IconCloudX = /* @__PURE__ */ icon(mdiCloudRemoveOutline)
export const IconCode = /* @__PURE__ */ icon(mdiCodeTags)
export const IconConfetti = /* @__PURE__ */ icon(mdiPartyPopper)
export const IconDatabase = /* @__PURE__ */ icon(mdiDatabaseOutline)
export const IconDeviceGamepad2 = /* @__PURE__ */ icon(mdiGamepadVariantOutline)
export const IconIndent = /* @__PURE__ */ icon(mdiFormatIndentIncrease)
export const IconOutdent = /* @__PURE__ */ icon(mdiFormatIndentDecrease)
export const IconDots = /* @__PURE__ */ icon(mdiDotsHorizontal)
export const IconDroplet = /* @__PURE__ */ icon(mdiWaterOutline)
export const IconExternalLink = /* @__PURE__ */ icon(mdiOpenInNew)
export const IconEye = /* @__PURE__ */ icon(mdiEyeOutline)
export const IconEyeOff = /* @__PURE__ */ icon(mdiEyeOffOutline)
export const IconFlag = /* @__PURE__ */ icon(mdiFlagOutline)
export const IconFolderPlus = /* @__PURE__ */ icon(mdiFolderPlusOutline)
export const IconHand = /* @__PURE__ */ icon(mdiHandBackRightOutline)
export const IconFolderSymlink = /* @__PURE__ */ icon(mdiFolderMoveOutline)
export const IconGift = /* @__PURE__ */ icon(mdiGiftOutline)
export const IconGrill = /* @__PURE__ */ icon(mdiGrillOutline)
export const IconHeart = /* @__PURE__ */ icon(mdiHeartOutline)
export const IconHome = /* @__PURE__ */ icon(mdiHomeOutline)
export const IconInfoCircle = /* @__PURE__ */ icon(mdiInformationOutline)
export const IconKeyboard = /* @__PURE__ */ icon(mdiKeyboardOutline)
export const IconLayoutColumns = /* @__PURE__ */ icon(mdiDockRight)
export const IconLayoutGrid = /* @__PURE__ */ icon(mdiViewGridOutline)
export const IconLayoutKanban = /* @__PURE__ */ icon(mdiViewColumnOutline)
export const IconLink = /* @__PURE__ */ icon(mdiLinkVariant)
export const IconList = /* @__PURE__ */ icon(mdiFormatListBulleted)
export const IconListCheck = /* @__PURE__ */ icon(mdiFormatListChecks)
export const IconLuggage = /* @__PURE__ */ icon(mdiBagSuitcaseOutline)
export const IconMail = /* @__PURE__ */ icon(mdiEmailOutline)
export const IconMap = /* @__PURE__ */ icon(mdiMapOutline)
export const IconMenu2 = /* @__PURE__ */ icon(mdiMenu)
export const IconMinus = /* @__PURE__ */ icon(mdiMinus)
export const IconMovie = /* @__PURE__ */ icon(mdiMovieOpenOutline)
export const IconMug = /* @__PURE__ */ icon(mdiCoffeeOutline)
export const IconMusic = /* @__PURE__ */ icon(mdiMusic)
export const IconPaperBag = /* @__PURE__ */ icon(mdiShoppingOutline)
export const IconPaw = /* @__PURE__ */ icon(mdiPawOutline)
export const IconPhone = /* @__PURE__ */ icon(mdiPhoneOutline)
export const IconPin = /* @__PURE__ */ icon(mdiPinOutline)
export const IconPinFilled = /* @__PURE__ */ icon(mdiPin)
export const IconPlane = /* @__PURE__ */ icon(mdiAirplane)
export const IconPlugConnected = /* @__PURE__ */ icon(mdiPowerPlugOutline)
export const IconPlus = /* @__PURE__ */ icon(mdiPlus)
export const IconRefresh = /* @__PURE__ */ icon(mdiRefresh)
export const IconRepeat = /* @__PURE__ */ icon(mdiRepeat)
export const IconRocket = /* @__PURE__ */ icon(mdiRocketLaunchOutline)
export const IconSchool = /* @__PURE__ */ icon(mdiSchoolOutline)
export const IconScissors = /* @__PURE__ */ icon(mdiContentCut)
export const IconSearch = /* @__PURE__ */ icon(mdiMagnify)
export const IconPencil = /* @__PURE__ */ icon(mdiPencilOutline)
export const IconServer = /* @__PURE__ */ icon(mdiServer)
export const IconSwap = /* @__PURE__ */ icon(mdiSwapHorizontal)
export const IconSettings = /* @__PURE__ */ icon(mdiCogOutline)
export const IconShirt = /* @__PURE__ */ icon(mdiTshirtCrewOutline)
export const IconShoppingCart = /* @__PURE__ */ icon(mdiCartOutline)
export const IconSock = /* @__PURE__ */ icon(mdiShoeSneaker)
export const IconSofa = /* @__PURE__ */ icon(mdiSofaOutline)
export const IconStar = /* @__PURE__ */ icon(mdiStarOutline)
export const IconStarFilled = /* @__PURE__ */ icon(mdiStar)
export const IconStethoscope = /* @__PURE__ */ icon(mdiStethoscope)
export const IconNote = /* @__PURE__ */ icon(mdiText)
export const IconSubtask = /* @__PURE__ */ icon(mdiFileTreeOutline)
export const IconTag = /* @__PURE__ */ icon(mdiTagOutline)
export const IconTeapot = /* @__PURE__ */ icon(mdiKettleOutline)
export const IconTent = /* @__PURE__ */ icon(mdiTent)
export const IconTool = /* @__PURE__ */ icon(mdiWrenchOutline)
export const IconTrash = /* @__PURE__ */ icon(mdiTrashCanOutline)
export const IconTrees = /* @__PURE__ */ icon(mdiPineTree)
export const IconUmbrella = /* @__PURE__ */ icon(mdiUmbrellaOutline)
export const IconUser = /* @__PURE__ */ icon(mdiAccountOutline)
export const IconUsers = /* @__PURE__ */ icon(mdiAccountMultipleOutline)
export const IconX = /* @__PURE__ */ icon(mdiClose)
