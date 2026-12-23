import { supabase, supabaseConfigured } from "./supabase";

type Response<T> = { data: T };
class ApiError extends Error { response: { data: { message: string }; status: number }; constructor(message: string, status = 400) { super(message); this.response = { data: { message }, status }; } }
const fail = (error: { message?: string; code?: string } | null, fallback = "Não foi possível concluir a operação.") => {
  if (error) throw new ApiError(error.code === "23505" ? "Este registro já está cadastrado." : error.message || fallback);
};
const currentUser = async () => {
  if (!supabaseConfigured) throw new ApiError("Configure VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.", 503);
  const { data, error } = await supabase.auth.getUser(); fail(error);
  if (!data.user) throw new ApiError("Faça login para continuar.", 401);
  return data.user;
};
const url = (raw: string) => new URL(raw, "https://finanbase.local");
const dateOnly = (value: string) => String(value || "").slice(0, 10);
const profile = (r: any) => ({ id:r.id,name:r.name,email:r.email,active:r.active,createdAt:r.created_at,updatedAt:r.updated_at });
const source = (r: any) => ({ id:r.id,userId:r.user_id,groupId:r.group_id,name:r.name,description:r.description,active:r.active,createdAt:r.created_at,updatedAt:r.updated_at });
const company = (r: any) => ({ id:r.id,userId:r.user_id,groupId:r.group_id,name:r.name,active:r.active,createdAt:r.created_at,updatedAt:r.updated_at });
const color = (r: any) => ({ id:r.id,userId:r.user_id,groupId:r.group_id,name:r.name,createdAt:r.created_at,updatedAt:r.updated_at });
const client = (r:any) => ({id:r.id,userId:r.user_id,groupId:r.group_id,name:r.name,place:r.place||"",phone:r.phone||"",active:r.active,createdAt:r.created_at,updatedAt:r.updated_at});
const product = (r:any) => ({id:r.id,userId:r.user_id,groupId:r.group_id,name:r.name,costPerMeter:Number(r.cost_per_meter),filamentMeters:Number(r.filament_meters),printingTimeMinutes:Number(r.printing_time_minutes)||0,saleValue:Number(r.sale_value),totalCost:Number(r.total_cost),imageUrl:r.image_url||"",modelFileUrl:r.model_file_url||"",active:r.active,createdAt:r.created_at,updatedAt:r.updated_at});
const transaction = (r: any) => ({ id:r.id,userId:r.user_id,groupId:r.group_id,sourceId:r.source_id||"",clientId:r.client_id||"",productId:r.product_id||"",date:dateOnly(r.date),description:r.description,category:r.category,type:r.type,value:Number(r.value),paymentMethod:r.payment_method,status:r.status,observation:r.observation,recurring:r.recurring,vehicle:r.vehicle||"",counterparty:r.counterparty||"",account:r.account||"",dueDate:dateOnly(r.due_date),paymentDate:dateOnly(r.payment_date),partialOrderId:r.partial_order_id||"",createdAt:r.created_at,updatedAt:r.updated_at });
const order = (r: any) => {const items=r.order_products||[],ids=items.map((item:any)=>item.product_id).filter(Boolean),names=items.map((item:any)=>item.products?.name).filter(Boolean),productItems=items.map((item:any)=>({productId:item.product_id,name:item.products?.name||"Produto",quantity:Number(item.quantity)||1,saleValue:Number(item.unit_sale_value??item.products?.sale_value)||0}));return { id:r.id,userId:r.user_id,groupId:r.group_id,sourceId:r.source_id||"",colorId:r.color_id||"",colorName:r.colors?.name||"",clientId:r.client_id||"",productId:r.product_id||ids[0]||"",productIds:ids.length?ids:(r.product_id?[r.product_id]:[]),productNames:names,productItems,productionStage:r.production_stage||undefined,title:r.title,customer:r.customer,dueDate:dateOnly(r.due_date),value:Number(r.value),status:r.status,paid:Boolean(r.paid)||r.status==="delivered",observation:r.observation,createdAt:r.created_at,updatedAt:r.updated_at,lastEditedById:r.updated_by||"",lastEditedByName:r.updated_by_name||"" }};
const transactionRow = (v:any) => ({
  user_id:v.userId,group_id:v.groupId,source_id:v.sourceId||null,client_id:v.clientId||null,product_id:v.productId||null,
  date:v.date,description:v.description,category:v.category,type:v.type,value:v.value,payment_method:v.paymentMethod,
  status:v.status,observation:v.observation||"",recurring:Boolean(v.recurring),
  // Campos exclusivos da oficina foram adicionados depois ao banco. Não os envie
  // em lançamentos comuns quando estiverem vazios, mantendo instalações antigas compatíveis.
  ...(v.vehicle?{vehicle:v.vehicle}:{}),
  ...(v.counterparty?{counterparty:v.counterparty}:{}),
  ...(v.account?{account:v.account}:{}),
  ...(v.dueDate?{due_date:v.dueDate}:{}),
  ...(v.paymentDate?{payment_date:v.paymentDate}:{})
});
const orderRow = (v:any) => ({ user_id:v.userId,group_id:v.groupId,source_id:v.sourceId||null,color_id:v.colorId||null,client_id:v.clientId||null,product_id:(v.productIds||[])[0]||v.productId||null,title:v.title,customer:v.customer,due_date:v.dueDate,value:v.value,status:v.status,paid:v.status==="delivered"?true:Boolean(v.paid),observation:v.observation||"" });
// The wildcard keeps order reads compatible while the unit-price migration is being applied.
const orderSelect="*,colors(name),order_products(*,products(name,sale_value))";
const saveOrderProducts=async(orderId:string,items:any[],desiredTotal:number)=>{
  if(!items.length)return;
  const rows=items.map((item:any)=>({order_id:orderId,product_id:item.productId,quantity:Math.max(1,Number(item.quantity)||1),unit_sale_value:Math.max(0,Number(item.saleValue)||0)}));
  let {error}=await supabase.from("order_products").insert(rows);
  if(error&&(error.code==="PGRST204"||error.code==="42703")){
    ({error}=await supabase.from("order_products").insert(rows.map(({unit_sale_value,...row}:any)=>row)));
    if(!error){const fallback=await supabase.from("orders").update({value:Math.max(0,Number(desiredTotal)||0)}).eq("id",orderId);error=fallback.error}
  }
  fail(error);
};
// Recebimentos parciais: ganhos em transactions ligados ao pedido por partial_order_id.
const paymentRoute=(p:string)=>{const m=p.match(/^\/orders\/([^/]+)\/payments(?:\/([^/]+))?$/);return m?{orderId:m[1],paymentId:m[2]}:null};
const paymentRow=(v:any)=>({date:v.date,value:Math.max(0.01,Number(v.value)||0),payment_method:v.paymentMethod||"Não informado",observation:v.observation||""});
const listOrderPayments=async(orderId:string)=>{const{data,error}=await supabase.from("transactions").select("*").eq("partial_order_id",orderId).order("date",{ascending:true}).order("created_at",{ascending:true});fail(error);return(data||[]).map(transaction)};

async function listTransactions(params: URLSearchParams) {
  await currentUser();
  if(!params.get("groupId"))return[];
  let q:any = supabase.from("transactions").select("*,orders!transactions_order_id_fkey(paid,status),income_sources(active)");
  if(params.get("userId"))q=q.eq("user_id",params.get("userId")); if(params.get("groupId"))q=q.eq("group_id",params.get("groupId")); if(params.get("sourceId"))q=q.eq("source_id",params.get("sourceId"));
  if(params.get("type"))q=q.eq("type",params.get("type")); if(params.get("status"))q=q.eq("status",params.get("status"));
  if(params.get("search"))q=q.ilike("description",`%${params.get("search")}%`); if(params.get("startDate"))q=q.gte("date",params.get("startDate")); if(params.get("endDate"))q=q.lte("date",params.get("endDate"));
  const {data,error}=await q.order("date",{ascending:false}); fail(error); return (data||[]).filter((row:any)=>(row.type!=="income" || row.income_sources?.active===true) && (!row.order_id || row.orders?.paid || row.orders?.status==="delivered")).map(transaction);
}
const recurringProjection=(items:any[])=>{const now=new Date(),current=now.getFullYear()*12+now.getMonth();return items.flatMap(t=>{if(!t.recurring)return[t];const[y,m,d]=t.date.split("-").map(Number),first=y*12+m-1,copies=[];for(let month=first;month<=current;month++){const year=Math.floor(month/12),index=month%12,day=Math.min(d,new Date(year,index+1,0).getDate());copies.push({...t,id:`${t.id}:${year}-${index+1}`,date:`${year}-${String(index+1).padStart(2,"0")}-${String(day).padStart(2,"0")}`})}return copies})};
const dashboardData=async(params:URLSearchParams)=>{const all=recurringProjection(await listTransactions(params)),valid=all.filter((t:any)=>t.status!=="cancelled"),paid=valid.filter((t:any)=>t.status==="paid"),income=paid.filter((t:any)=>t.type==="income"),expense=paid.filter((t:any)=>t.type==="expense");return{all,valid:paid,summary:{balance:income.reduce((s:number,t:any)=>s+t.value,0)-expense.reduce((s:number,t:any)=>s+t.value,0),income:income.reduce((s:number,t:any)=>s+t.value,0),expense:expense.reduce((s:number,t:any)=>s+t.value,0),pending:valid.filter((t:any)=>t.status==="pending").reduce((s:number,t:any)=>s+t.value,0),count:all.length}}};

async function get<T>(raw:string):Promise<Response<T>>{const u=url(raw),p=u.pathname,params=u.searchParams;
  if(p==="/auth/session"){const user=await currentUser();const {data,error}=await supabase.from("profiles").select("*").eq("id",user.id).single();fail(error);if(!data.active){await supabase.auth.signOut();throw new ApiError("Conta indisponível.",403);}return{data:{user:{id:user.id,name:data.name,email:user.email}} as T}}
  if(p==="/users"){const user=await currentUser();if(!params.get("groupId")){const{data,error}=await supabase.from("profiles").select("*").eq("id",user.id);fail(error);return{data:(data||[]).map(profile) as T}}const{data:members,error:memberError}=await supabase.from("group_members").select("user_id").eq("group_id",params.get("groupId"));fail(memberError);const ids=(members||[]).map((member:any)=>member.user_id);if(!ids.length)return{data:[] as T};const{data,error}=await supabase.from("profiles").select("*").in("id",ids).order("name");fail(error);return{data:(data||[]).map(profile) as T}}
  if(p==="/groups"){const user=await currentUser();const{data:members,error:me}=await supabase.from("group_members").select("group_id").eq("user_id",user.id);fail(me);const ids=(members||[]).map((m:any)=>m.group_id);if(!ids.length)return{data:[] as T};const{data,error}=await supabase.from("groups").select("*").in("id",ids).order("created_at");fail(error);return{data:(data||[]).map((g:any)=>({id:g.id,name:g.name,code:g.code,ownerId:g.owner_id,isDefault:g.is_default,memberCount:g.member_count||1,filamentCostPerMeter:Number(g.filament_cost_per_meter??0.3),workshopContracted:Boolean(g.workshop_contracted),workshopEnabled:Boolean(g.workshop_contracted&&g.workshop_enabled),createdAt:g.created_at})) as T}}
  if(p==="/income-sources"){await currentUser();if(!params.get("groupId"))return{data:[] as T};let q:any=supabase.from("income_sources").select("*").order("name");if(params.get("userId"))q=q.eq("user_id",params.get("userId"));if(params.get("groupId"))q=q.eq("group_id",params.get("groupId"));const{data,error}=await q;fail(error);return{data:(data||[]).map(source) as T}}
  if(p==="/companies"){await currentUser();if(!params.get("groupId"))return{data:[] as T};let q:any=supabase.from("companies").select("*").order("name");if(params.get("userId"))q=q.eq("user_id",params.get("userId"));if(params.get("groupId"))q=q.eq("group_id",params.get("groupId"));const{data,error}=await q;fail(error);return{data:(data||[]).map(company) as T}}
  if(p==="/colors"){await currentUser();if(!params.get("groupId"))return{data:[] as T};let q:any=supabase.from("colors").select("*").order("name").limit(5);if(params.get("userId"))q=q.eq("user_id",params.get("userId"));if(params.get("groupId"))q=q.eq("group_id",params.get("groupId"));if(params.get("search"))q=q.ilike("name",`%${params.get("search")}%`);const{data,error}=await q;fail(error);return{data:(data||[]).map(color) as T}}
  if(p==="/clients"||p==="/products"){const authUser=await currentUser();if(!params.get("groupId"))return{data:[] as T};const table=p==="/clients"?"clients":"products",mapper=p==="/clients"?client:product;let q:any=supabase.from(table).select("*").order("name");if(params.get("groupId"))q=q.eq("group_id",params.get("groupId"));if(params.get("userId"))q=q.eq("user_id",params.get("userId"));if(params.get("search"))q=q.ilike("name",`%${params.get("search")}%`);const{data,error}=await q;fail(error);if(p==="/products")console.info("[Finanbase][produtos-db]",{authenticatedUserId:authUser.id,requestedGroupId:params.get("groupId"),requestedUserId:params.get("userId")||null,count:(data||[]).length,rows:(data||[]).map((row:any)=>({id:row.id,name:row.name,groupId:row.group_id,userId:row.user_id}))});return{data:(data||[]).map(mapper) as T}}
  const payments=paymentRoute(p);if(payments){await currentUser();return{data:await listOrderPayments(payments.orderId) as T}}
  if(p.startsWith("/orders/")){await currentUser();const{data,error}=await supabase.from("orders").select(orderSelect).eq("id",p.split("/").pop()).single();fail(error);return{data:order(data) as T}}
  if(p==="/orders"){await currentUser();if(!params.get("groupId"))return{data:[] as T};let q:any=supabase.from("orders").select(orderSelect).order("created_at",{ascending:true});if(params.get("userId"))q=q.eq("user_id",params.get("userId"));if(params.get("groupId"))q=q.eq("group_id",params.get("groupId"));if(params.get("sourceId"))q=q.eq("source_id",params.get("sourceId"));const{data,error}=await q;fail(error);return{data:(data||[]).map(order) as T}}
  if(p.startsWith("/transactions/")){await currentUser();const{data,error}=await supabase.from("transactions").select("*").eq("id",p.split("/").pop()).single();fail(error);return{data:transaction(data) as T}}
  if(p==="/transactions"){let items=await listTransactions(params);const total=items.length,limit=Number(params.get("limit")||10),page=Number(params.get("page")||1),summary=items.reduce((s:any,t:any)=>{if(t.status==="paid"){s.totalValue+=t.type==="income"?t.value:-t.value;t.type==="income"?s.totalIncome+=t.value:s.totalExpense+=t.value}return s},{totalValue:0,totalIncome:0,totalExpense:0});return{data:{data:items.slice((page-1)*limit,page*limit),pagination:{page,limit,total,totalPages:Math.ceil(total/limit)},summary} as T}}
  if(p==="/dashboard/summary"){const d=await dashboardData(params);return{data:d.summary as T}}
  if(p==="/dashboard/charts"){const{valid}=await dashboardData(params),group=(key:(t:any)=>string)=>Object.values(valid.reduce((a:any,t:any)=>{const n=key(t);a[n]??={name:n,income:0,expense:0};a[n][t.type]+=t.value;return a},{})),monthly=group((t:any)=>t.date.slice(0,7));let balance=0;const evolution=[...valid].sort((a:any,b:any)=>a.date.localeCompare(b.date)).map((t:any)=>({date:t.date,balance:balance+=t.type==="income"?t.value:-t.value}));return{data:{monthly,evolution,categories:group((t:any)=>t.category),payments:group((t:any)=>t.paymentMethod)} as T}}
  if(p==="/settings/excel")return{data:{workbookId:"Supabase PostgreSQL",worksheet:"Tabelas protegidas por RLS",connected:supabaseConfigured,configured:supabaseConfigured,message:supabaseConfigured?"Supabase configurado.":"Configure as variáveis do Supabase."} as T};
  throw new ApiError("Rota não encontrada.",404);
}

async function post<T>(p:string,v?:any):Promise<Response<T>>{
  if(p==="/auth/login"){if(!supabaseConfigured)throw new ApiError("Configure o Supabase no Vercel.",503);const{data,error}=await supabase.auth.signInWithPassword({email:v.email,password:v.password});fail(error);const authUser=data.user;if(!authUser)throw new ApiError("Login não concluído.",401);const{data:pr,error:pe}=await supabase.from("profiles").select("name,active").eq("id",authUser.id).single();fail(pe);if(!pr || !pr.active){await supabase.auth.signOut();throw new ApiError("Conta indisponivel.",403);}if(!pr)throw new ApiError("Perfil não encontrado.",404);return{data:{user:{id:authUser.id,name:pr.name,email:authUser.email}} as T}}
  if(p==="/auth/signup"){const{data,error}=await supabase.auth.signUp({email:v.email,password:v.password,options:{data:{name:v.name}}});fail(error);return{data:{user:data.session&&data.user?{id:data.user.id,name:v.name,email:data.user.email}:null,message:data.session?"Conta criada.":"Confira seu e-mail para confirmar a conta."} as T}}
  if(p==="/auth/logout"){await supabase.auth.signOut();return{data:undefined as T}}
  const user=await currentUser();let result:any;
  const payments=paymentRoute(p);
  if(payments&&!payments.paymentId){const{data:o,error:orderError}=await supabase.from("orders").select("id,group_id,source_id,client_id,product_id,title").eq("id",payments.orderId).single();fail(orderError);if(!o)throw new ApiError("Pedido não encontrado.",404);result=await supabase.from("transactions").insert({user_id:user.id,group_id:o.group_id,source_id:o.source_id||null,client_id:o.client_id||null,product_id:o.product_id||null,partial_order_id:o.id,description:`Recebimento parcial - ${o.title}`,category:"Pedidos",type:"income",status:"paid",recurring:false,...paymentRow(v)}).select().single();fail(result.error);return{data:transaction(result.data) as T}}
  if(p==="/groups"){const code=crypto.randomUUID().replace(/-/g,"").slice(0,8).toUpperCase();const{data:g,error}=await supabase.from("groups").insert({owner_id:user.id,name:v.name,code}).select().single();fail(error);const{error:memberError}=await supabase.from("group_members").insert({group_id:g.id,user_id:user.id});fail(memberError);return{data:{id:g.id,name:g.name,code:g.code,ownerId:g.owner_id,isDefault:g.is_default,memberCount:1,createdAt:g.created_at} as T}}
  if(p==="/groups/join"){const{data,error}=await supabase.rpc("join_group_by_code",{group_code:String(v.code).trim().toUpperCase()});fail(error);const g=Array.isArray(data)?data[0]:data;return{data:{id:g.id,name:g.name,code:g.code,ownerId:g.owner_id,isDefault:g.is_default,memberCount:g.member_count||1,createdAt:g.created_at} as T}}
  if(p==="/income-sources")result=await supabase.from("income_sources").insert({user_id:user.id,group_id:v.groupId,name:v.name,description:v.description||""}).select().single();
  else if(p==="/companies")result=await supabase.from("companies").insert({user_id:user.id,group_id:v.groupId,name:v.name}).select().single();
  else if(p==="/colors")result=await supabase.from("colors").insert({user_id:user.id,group_id:v.groupId,name:v.name}).select().single();
  else if(p==="/clients")result=await supabase.from("clients").insert({user_id:user.id,group_id:v.groupId,name:v.name,place:v.place||"",phone:v.phone||""}).select().single();
  else if(p==="/products")result=await supabase.from("products").insert({user_id:user.id,group_id:v.groupId,name:v.name,cost_per_meter:v.costPerMeter||0,filament_meters:v.filamentMeters||0,printing_time_minutes:Math.max(0,Math.round(Number(v.printingTimeMinutes)||0)),sale_value:v.saleValue||0,image_url:v.imageUrl||"",model_file_url:v.modelFileUrl||""}).select().single();
  else if(p==="/transactions")result=await supabase.from("transactions").insert({...transactionRow(v),user_id:user.id}).select().single();
  else if(p==="/orders"){const{data:created,error:createError}=await supabase.from("orders").insert({...orderRow(v),user_id:user.id}).select("id").single();fail(createError);if(!created)throw new ApiError("Pedido não foi criado.");const productItems:any[]=(v.productItems||[]).filter((item:any)=>item.productId);await saveOrderProducts(created.id,productItems,v.value);const{data,error}=await supabase.from("orders").select(orderSelect).eq("id",created.id).single();fail(error);return{data:order(data) as T}}
  else if(p==="/sheets/test")return{data:{connected:supabaseConfigured,configured:supabaseConfigured,message:"Supabase conectado."} as T};
  else throw new ApiError("Operação não suportada.",404);fail(result.error);const mapper=p==="/income-sources"?source:p==="/companies"?company:p==="/colors"?color:p==="/clients"?client:p==="/products"?product:p==="/transactions"?transaction:order;return{data:mapper(result.data) as T};
}
async function put<T>(p:string,v:any):Promise<Response<T>>{const user=await currentUser(),id=p.split("/").pop();let result:any,mapper:any;
  if(p.startsWith("/production-orders/")){
    if(!["modeling","printing","painting","delivery","complete"].includes(v.stage)) throw new ApiError("Etapa inválida.");
    const changes=v.stage==="complete"?{status:"delivered",paid:true}:{production_stage:v.stage,...(v.stage==="delivery"?{status:"ready"}:{status:"production"})};
    result=await supabase.from("orders").update(changes).eq("id",id).eq("group_id",v.groupId).not("status","in","(delivered,cancelled)").select(orderSelect).single();
    fail(result.error); window.dispatchEvent(new Event("orders-updated")); return{data:order(result.data) as T};
  }
  const payments=paymentRoute(p);
  if(payments?.paymentId){result=await supabase.from("transactions").update(paymentRow(v)).eq("id",payments.paymentId).eq("partial_order_id",payments.orderId).select().single();fail(result.error);return{data:transaction(result.data) as T}}
  if(p.startsWith("/users/")){result=await supabase.from("profiles").update({name:v.name,email:v.email}).eq("id",user.id).select().single();mapper=profile}
  else if(p.startsWith("/groups/")){const changes:any={};if(v.name!==undefined)changes.name=String(v.name).trim();if(v.filamentCostPerMeter!==undefined)changes.filament_cost_per_meter=Number(v.filamentCostPerMeter);if(v.workshopEnabled!==undefined)changes.workshop_enabled=Boolean(v.workshopEnabled);result=await supabase.from("groups").update(changes).eq("id",id).eq("owner_id",user.id).select().single();mapper=(g:any)=>({id:g.id,name:g.name,code:g.code,ownerId:g.owner_id,isDefault:g.is_default,memberCount:g.member_count||1,filamentCostPerMeter:Number(g.filament_cost_per_meter??0.3),workshopContracted:Boolean(g.workshop_contracted),workshopEnabled:Boolean(g.workshop_contracted&&g.workshop_enabled),createdAt:g.created_at})}
  else if(p.startsWith("/income-sources/")){result=await supabase.from("income_sources").update({name:v.name,description:v.description,active:v.active}).eq("id",id).select().single();mapper=source}
  else if(p.startsWith("/companies/")){result=await supabase.from("companies").update({name:v.name,active:v.active}).eq("id",id).select().single();mapper=company}
  else if(p.startsWith("/clients/")){result=await supabase.from("clients").update({name:v.name,place:v.place||"",phone:v.phone||"",active:v.active}).eq("id",id).select().single();mapper=client}
  else if(p.startsWith("/products/")){result=await supabase.from("products").update({name:v.name,cost_per_meter:v.costPerMeter||0,filament_meters:v.filamentMeters||0,printing_time_minutes:Math.max(0,Math.round(Number(v.printingTimeMinutes)||0)),sale_value:v.saleValue||0,image_url:v.imageUrl||"",model_file_url:v.modelFileUrl||"",active:v.active}).eq("id",id).select().single();mapper=product}
  else if(p.startsWith("/transactions/")){result=await supabase.from("transactions").update(transactionRow(v)).eq("id",id).select().single();mapper=transaction}
  else if(p.startsWith("/orders/")){const orderId=String(id);const{error:updateError}=await supabase.from("orders").update(orderRow(v)).eq("id",orderId);fail(updateError);const{error:deleteItemsError}=await supabase.from("order_products").delete().eq("order_id",orderId);fail(deleteItemsError);const productItems:any[]=(v.productItems||[]).filter((item:any)=>item.productId);await saveOrderProducts(orderId,productItems,v.value);result=await supabase.from("orders").select(orderSelect).eq("id",orderId).single();mapper=order}
  else throw new ApiError("Operação não suportada.",404);fail(result.error);return{data:mapper(result.data) as T};
}
async function del<T>(p:string):Promise<Response<T>>{await currentUser();const id=p.split("/").pop();const payments=paymentRoute(p);if(payments?.paymentId){const{data,error}=await supabase.from("transactions").delete().eq("id",payments.paymentId).eq("partial_order_id",payments.orderId).select("id");fail(error);if(!data?.length)throw new ApiError("Recebimento não encontrado ou sem permissão para excluir.",404);return{data:undefined as T}}if(p.startsWith("/groups/")){const{error}=await supabase.rpc("delete_owned_group",{target_group:id});fail(error);return{data:undefined as T}}const table=p.startsWith("/income-sources/")?"income_sources":p.startsWith("/companies/")?"companies":p.startsWith("/clients/")?"clients":p.startsWith("/products/")?"products":p.startsWith("/colors/")?"colors":p.startsWith("/transactions/")?"transactions":p.startsWith("/orders/")?"orders":"";if(!table)throw new ApiError("Operação não suportada.",404);const{data,error}=await supabase.from(table).delete().eq("id",id).select("id");fail(error);if(!data?.length)throw new ApiError("Registro não encontrado ou sem permissão para excluir.",404);return{data:undefined as T}}
export const api={get,post,put,delete:del};
export const errorMessage=(e:unknown)=>e instanceof ApiError?e.response.data.message:e instanceof Error?e.message:"Ocorreu um erro inesperado.";
