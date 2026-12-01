import mongoose from "mongoose";

const filterSchema = new mongoose.Schema(
    {
        clientId:{type:mongoose.Schema.Types.ObjectId,ref:"Client",required:true},
        // The purification system these filters belong to (rounds are ordered per system)
        systemId:{type:mongoose.Schema.Types.ObjectId,ref:"PurificationSystem"},
        // The day the filters in this round were actually installed / changed.
        // Rounds saved before this field existed don't have it (use createdAt as "recorded on").
        changedOn: {type:Date},
        // "Missing filter information": a replacement the records show happened (a dash in the sheet)
        // but whose date and filters are unknown. It sits right after the known change it follows
        // (missingAfter = that change's date), is numbered like any change, never counts as the latest
        // round and changes no due dates (its due-date fields copy the change before it).
        missing: {type:Boolean},
        missingAfter: {type:Date},
        // Next due date for each filter (changedOn + its replacement period, or carried over
        // from the previous round for filters not changed in this round)
        u3_ChangeDate : {type:Date, required:true},
        ro_ChangeDate:{type:Date,required:true},
        pc_ChangeDate:{type:Date,required:true},
        rc_ChangeDate:{type:Date,required:true},
        changeCycle: {type:String,required:true},
        changeCycleIndex: {type:Number,required:true},
        filtersChanged:[{type:String,required:true}],
        filterChangeHistory:[
            {
                filterName:{type:String,required:true},
                // When this filter was installed / changed (older rounds: the previous due date)
                prevDate:{type:Date,required:true},
                // When it is next due
                nextDate:{type:Date,required:true},
             }],

        adminId: {type:mongoose.Schema.Types.ObjectId,ref:"User",required:true},
        comments: {type:String},
        status: [
            {
                filterName: {type: String, enum:["u3","ro","pc","rc"], required: true},
                status :{type:String, enum: ["Active", "Replaced", "Past Due"],default: "Active",}
            },
        ],
    },
    {
        timestamps:true
    }
) 

const Filter = mongoose.models?.Filter || mongoose.model("Filter",filterSchema);
export default Filter;