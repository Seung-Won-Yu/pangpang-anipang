import bag from "@/assets/icon/bag.webp";
import book from "@/assets/icon/book.webp";
import bulb from "@/assets/icon/bulb.webp";
import calendar from "@/assets/icon/calendar.webp";
import clock from "@/assets/icon/clock.webp";
import coin from "@/assets/icon/coin.webp";
import crown from "@/assets/icon/crown.webp";
import friends from "@/assets/icon/friends.webp";
import gear from "@/assets/icon/gear.webp";
import gift from "@/assets/icon/gift.webp";
import hammer from "@/assets/icon/hammer.webp";
import heart from "@/assets/icon/heart.webp";
import help from "@/assets/icon/help.webp";
import home from "@/assets/icon/home.webp";
import share from "@/assets/icon/share.webp";
import shuffle from "@/assets/icon/shuffle.webp";
import star from "@/assets/icon/star.webp";
import target from "@/assets/icon/target.webp";
import ticket from "@/assets/icon/ticket.webp";
import trophy from "@/assets/icon/trophy.webp";
import world from "@/assets/icon/world.webp";

const art = {
  bag,
  book,
  bulb,
  calendar,
  clock,
  coin,
  crown,
  friends,
  gear,
  gift,
  hammer,
  heart,
  help,
  home,
  share,
  shuffle,
  star,
  target,
  ticket,
  trophy,
  world,
};

export type ArtName = keyof typeof art;

/** tools/render_icons.py가 그린 메뉴·자원·아이템 그림. 뜻은 옆의 글자나 단추 이름이 전한다. */
export function Art({ name, size = 40 }: { name: ArtName; size?: number }) {
  return (
    <img className="art" src={art[name]} width={size} height={size} alt="" draggable={false} />
  );
}
