/* Parameterized database access only. Application decisions live in services. */
export class DinnersRepository {
  constructor(pool){this.pool=pool;}
  async transaction(userId,work,{readOnly=false}={}) {
    const db=await this.pool.connect();
    try {
      await db.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
      await db.query("SELECT set_config('app.user_id',$1,true)",[userId]);
      const result=await work(db);await db.query('COMMIT');return result;
    }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}finally{db.release();}
  }
  async clock(db){return new Date((await db.query('SELECT clock_timestamp() AS time')).rows[0].time);}
  async profile(db,id){return (await db.query('SELECT id,full_name FROM dinner_app.profiles WHERE id=$1',[id])).rows[0] || null;}
  async registrations(db,studentId,id){
    return (await db.query(`SELECT id,dinner_id,student_id,status,family_seats,dietary_notes,family_dietary_notes,created_at,status_changed_at
      FROM dinner_app.registrations WHERE student_id=$1${id?' AND id=$2':''} ORDER BY created_at DESC,id`,id?[studentId,id]:[studentId])).rows;
  }
  async registration(db,id,studentId,{lock=false}={}){
    return (await db.query(`SELECT id,dinner_id,student_id,status,family_seats,dietary_notes,family_dietary_notes,created_at,status_changed_at
      FROM dinner_app.registrations WHERE id=$1 AND student_id=$2${lock?' FOR UPDATE':''}`,[id,studentId])).rows[0] || null;
  }
  async dinner(db,id,{lock=false}={}){
    return (await db.query(`SELECT id,host_id,title,topic_category,description,address,arrival_instructions,starts_at,ends_at,signup_deadline,guest_capacity,status,updated_at
      FROM dinner_app.dinners WHERE id=$1${lock?' FOR UPDATE':''}`,[id])).rows[0] || null;
  }
  async hosted(db,hostId){return (await db.query('SELECT id FROM dinner_app.dinners WHERE host_id=$1 ORDER BY starts_at,id',[hostId])).rows;}
  async roster(db,id){return (await db.query(`SELECT r.id,r.student_id,r.status,r.family_seats,r.dietary_notes,r.family_dietary_notes,r.created_at,r.status_changed_at,p.full_name
    FROM dinner_app.registrations r JOIN dinner_app.profiles p ON p.id=r.student_id WHERE r.dinner_id=$1 ORDER BY r.created_at,r.id`,[id])).rows;}
  async updates(db,id){return (await db.query('SELECT id,kind,body,created_at FROM dinner_app.dinner_updates WHERE dinner_id=$1 ORDER BY created_at DESC,id',[id])).rows;}
  async dietary(db,studentId){return (await db.query('SELECT * FROM dinner_app.dietary_preferences WHERE profile_id=$1',[studentId])).rows[0] || null;}
  async cancelRegistration(db,id,time){await db.query("UPDATE dinner_app.registrations SET status='cancelled',status_changed_at=$2 WHERE id=$1",[id,time]);}
  async updateDinner(db,id,changes,time){await db.query(`UPDATE dinner_app.dinners SET title=$2,description=$3,address=$4,starts_at=$5,ends_at=$6,guest_capacity=$7,signup_deadline=$8,updated_at=$9 WHERE id=$1`,[id,changes.title,changes.description,changes.address,changes.starts_at,changes.ends_at,changes.guest_capacity,changes.signup_deadline,time]);}
  async cancelDinner(db,id,time){await db.query("UPDATE dinner_app.dinners SET status='cancelled',updated_at=$2 WHERE id=$1",[id,time]);}
  async addUpdate(db,id,kind,body,time){await db.query('INSERT INTO dinner_app.dinner_updates(dinner_id,kind,body,created_at) VALUES($1,$2,$3,$4)',[id,kind,body,time]);}
}
