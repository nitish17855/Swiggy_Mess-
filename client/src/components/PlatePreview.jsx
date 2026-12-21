export function sideArt(key) {
  return key==='rajma' ? '/assets/rajma.webp' : key==='paneer' ? '/assets/paneer.webp' : '/assets/chana.webp';
}

export function PlatePreview({showSide, items, sideKey='chana', dishName='Chana masala'}) {
  return <figure>
    <div className="stage" role="img" aria-label={'Illustrative mess dinner' + (showSide?' with a bowl of '+dishName:' without an extra side')}>
      <img src="/assets/thali.webp" alt="" className="plate" fetchPriority="high"/>
      <img src={sideArt(sideKey)} alt="" className={'bowl' + (showSide?' added':'')}/>
    </div>
    {items && <figcaption><b>Mess dinner</b> {items.map(item=><span key={item}>{item}</span>)}</figcaption>}
  </figure>;
}